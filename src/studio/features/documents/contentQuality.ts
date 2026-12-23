import { parseRef } from "../../linkRefs";

export interface Findings {
  empty: string[];
  bricks: string[];
  alt: string[];
  invalid: string[];
  unknown: string[];
  checked: number;
}

export function classifyLink(raw: string, path: string, ids: Set<string>) {
  const value = raw.trim();
  if (!value || value === "#" || /[\u0000-\u001f]/.test(value)) return "invalid";
  const ref = parseRef(value.split(/[?#]/)[0]);
  if (ref) return "reference";
  if (/^(document|asset):/i.test(value)) return "invalid";
  try {
    if (value.startsWith("#")) {
      const anchor = decodeURIComponent(value.slice(1));
      return ids.has(anchor) || anchor.toLowerCase() === "top" ? "valid" : "invalid";
    }
    const url = new URL(value, "https://preview.invalid" + path);
    if (url.username || url.password || /^(javascript|data|vbscript|file):$/.test(url.protocol)) return "invalid";
    if (url.protocol === "mailto:") return /^[^@\s]+@[^@\s]+$/.test(url.pathname) ? "unknown" : "invalid";
    if (url.protocol === "tel:" && !/\d/.test(url.pathname)) return "invalid";
    if (/^https?:/i.test(value) && !/^https?:\/\/[^/\s]/i.test(value)) return "invalid";
    return "unknown";
  } catch { return "invalid"; }
}

export function inspectContent(doc: Document, path: string) {
  const result: Findings = { empty: [], bricks: [], alt: [], invalid: [], unknown: [], checked: 0 };
  const ids = new Set(Array.from(doc.querySelectorAll("[id],a[name]"), el => el.id || el.getAttribute("name") || ""));
  const groups = new Map<Element, boolean[]>();
  const targets = new Map<string, string>();
  for (const el of doc.querySelectorAll<HTMLElement>("[data-tonkago-editable]")) {
    const kind = el.dataset.tonkagoType?.replace(/^core\//, "");
    const brick = el.closest<HTMLElement>(".tonkago-brick[data-brick-id]");
    const name = (brick ? brick.dataset.brick + " / " : "") + el.dataset.tonkagoEditable;
    const value = (el.querySelector<HTMLInputElement>(".tonkago-inline-text")?.value ?? el.dataset.tonkagoValue ?? "").trim();
    let empty = !value;
    if (kind === "link") {
      const target = el.dataset.tonkagoTarget?.trim() || "";
      empty = !target && !value;
      if (!empty) targets.set(target, name);
    } else if (kind === "wysiwyg") {
      const editor = el.querySelector("[contenteditable=true]");
      empty = editor ? !editor.textContent?.trim() && !editor.querySelector("img,video,iframe,hr") :
        !value.replace(/<[^>]*>|&nbsp;/gi, "").trim() && !/<(img|video|iframe|hr)\b/i.test(value);
    } else if (kind === "image") {
      const image = el.querySelector("img");
      empty = !value && !image?.getAttribute("src");
      if (!empty && image && !image.hasAttribute("alt")) result.alt.push(name);
    } else if (!["input", "textarea", "number", "date", "numeric"].includes(kind ?? "")) continue;
    if (empty) result.empty.push(name);
    if (brick) {
      const states = groups.get(brick) ?? [];
      states.push(empty);
      groups.set(brick, states);
    }
  }
  let index = 0;
  for (const brick of doc.querySelectorAll<HTMLElement>(".tonkago-brick[data-brick-id]")) {
    index++;
    const states = groups.get(brick);
    if (states?.length && states.every(Boolean) && states.length === brick.querySelectorAll("[data-tonkago-editable]").length) {
      result.bricks.push(index + " · " + brick.dataset.brick);
    }
  }
  for (const link of doc.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (link.closest('[data-tonkago-type="link"],.tonkago-editable-label,[data-tonkago-ui]')) continue;
    const href = link.getAttribute("href")?.trim() ?? "";
    targets.set(href, link.textContent?.trim().slice(0, 60) || href.split(/[?#]/)[0].slice(0, 80) || "#");
  }
  const refs: [string, string][] = [];
  for (const [value, name] of targets) {
    const status = classifyLink(value, path, ids);
    if (status === "valid") result.checked++;
    else if (status === "reference" || (status === "unknown" && /^\/(?![\\/])/.test(value))) {
      refs.push([value, name]);
    }
    else result[status].push(name);
  }
  return { result, refs };
}
