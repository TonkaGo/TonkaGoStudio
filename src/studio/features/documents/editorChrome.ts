// Editor-chrome helpers for the iframe layout editor: the icon font URL
// and the field menu button injected into the preview document.
import { getTonkaIcon } from "../../ui/tonka-icons";

export const iconFontURL = new URL("../../ui/material-symbols-outlined.woff2", import.meta.url).href;

export function editorIcon(doc: Document, name: string): HTMLSpanElement {
  const icon = doc.createElement("span");
  icon.className = "tonkago-editor-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = getTonkaIcon(name);
  return icon;
}

// The single editor-style field menu button: every media
// field (image/video/pdf/...) gets this same element in its
// top-right corner — filled or empty — opening its own menu.
// Styling lives in the injected editor stylesheet under
// .tonkago-editor-icon-btn (studio primary colour).
export function editorMenuButton(doc: Document, opts: { title: string; icon?: string; glyph?: string }): HTMLButtonElement {
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "tonkago-media-menu-btn tonkago-editor-icon-btn";
  if (opts.glyph) {
    btn.textContent = opts.glyph;
  } else {
    btn.appendChild(editorIcon(doc, opts.icon ?? "more_horiz"));
  }
  btn.title = opts.title;
  btn.setAttribute("aria-label", opts.title);
  return btn;
}

export function toolbarButton(doc: Document, icon: string, title: string,
  handler: (element: HTMLButtonElement) => void): HTMLButtonElement {
  const element = doc.createElement("button");
  element.appendChild(editorIcon(doc, icon));
  element.type = "button";
  element.title = title;
  element.setAttribute("aria-label", title);
  element.addEventListener("click", () => handler(element));
  return element;
}

// A fixed reference belongs to the template or property, never to the page draft.
export function attachFixedSnippet(marker: HTMLElement, title: string, open: () => void) {
  // Embedded links and forms must not navigate the editing iframe.
  for (const child of marker.children) {
    if (!child.classList.contains("tonkago-editable-label")) child.setAttribute("inert", "");
  }
  marker.classList.add("tonkago-editable-self");
  const button = editorMenuButton(marker.ownerDocument, { title, icon: "pencil" });
  marker.append(button);
  marker.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    open();
  });
}
