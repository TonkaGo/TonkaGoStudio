// sanitizeRichText mirrors the server allowlist (internal/core/htmlsan)
// in the studio. Every HTML string that the WYSIWYG editor puts into
// the live DOM goes through it first: stored values that were never
// sanitized as rich text (a field retyped to wysiwyg) and bundle action
// replacements. Parsing uses DOMParser, whose document is inert: no
// script runs and no resource loads while the input is inspected.

const allowedTags: Record<string, readonly string[]> = {
  p: ["class", "style"], br: [], hr: [],
  div: ["class", "style"], span: [],
  b: [], strong: [], i: [], em: [], u: [], s: [],
  small: [], sub: [], sup: [],
  h1: ["class", "style"], h2: ["class", "style"], h3: ["class", "style"],
  h4: ["class", "style"], h5: ["class", "style"], h6: ["class", "style"],
  ul: [], ol: [], li: ["class", "style"],
  blockquote: ["class", "style"], pre: ["class", "style"], code: [],
  table: [], thead: [], tbody: [], tfoot: [], tr: [],
  td: ["colspan", "rowspan"], th: ["colspan", "rowspan"],
  caption: [],
  figure: ["class"], figcaption: [],
  a: ["href", "title", "data-ref"],
  img: ["src", "alt", "title", "width", "height"],
};

const droppedWithContent = new Set(["script", "style", "iframe", "object", "embed", "noscript", "template"]);
const voidTags = new Set(["br", "hr", "img"]);

function allowedURL(raw: string): boolean {
  const value = raw.trim().toLowerCase();
  if (value === "" || value.startsWith("#") || value.startsWith("/")) return true;
  return ["http://", "https://", "mailto:", "tel:"].some((scheme) => value.startsWith(scheme));
}

function allowedClass(raw: string): string {
  return raw
    .split(/\s+/)
    .filter((name) =>
      ["text-left", "text-center", "text-right", "text-justify", "tonkago-figure"].includes(name)
      || /^tonkago-rte-[A-Za-z0-9_-]{1,68}$/.test(name))
    .join(" ");
}

function allowedStyle(raw: string): string {
  for (const declaration of raw.split(";")) {
    const index = declaration.indexOf(":");
    if (index < 0 || declaration.slice(0, index).trim().toLowerCase() !== "text-align") continue;
    const alignment = declaration.slice(index + 1).trim().toLowerCase();
    if (["left", "center", "right", "justify"].includes(alignment)) return `text-align: ${alignment}`;
  }
  return "";
}

function escapeHTML(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&#34;")
    .replace(/'/g, "&#39;");
}

function render(node: Node, out: string[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    out.push(escapeHTML(node.nodeValue ?? ""));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  const tag = element.localName.toLowerCase();
  if (droppedWithContent.has(tag)) return;
  const attrs = allowedTags[tag];
  if (!attrs) {
    element.childNodes.forEach((child) => render(child, out));
    return;
  }
  out.push(`<${tag}`);
  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    if (!attrs.includes(name)) continue;
    let value = attr.value;
    if ((name === "href" || name === "src") && !allowedURL(value)) continue;
    if (name === "class") value = allowedClass(value);
    if (name === "style") value = allowedStyle(value);
    if ((name === "class" || name === "style") && value === "") continue;
    out.push(` ${name}="${escapeHTML(value)}"`);
  }
  out.push(">");
  if (voidTags.has(tag)) return;
  element.childNodes.forEach((child) => render(child, out));
  out.push(`</${tag}>`);
}

export function sanitizeRichText(raw: string): string {
  if (!raw) return "";
  const parsed = new DOMParser().parseFromString(`<!DOCTYPE html><body>${raw}`, "text/html");
  const out: string[] = [];
  parsed.body.childNodes.forEach((child) => render(child, out));
  return out.join("");
}
