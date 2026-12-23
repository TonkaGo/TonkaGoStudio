import { t } from "./i18n";
import type { WysiwygStyle } from "../api/documents";
import { useSdkStore } from "./sdk/sdkStore";
import { parseRef } from "./linkRefs";
import { uiPrompt } from "./ui/dialogs";
import { sanitizeRichText } from "./htmlSanitize";

// setLinkTarget stores a link target on an anchor: an internal reference
// keeps its canonical data-ref (the server writes the href on save), any
// other target is the href itself.
export function setLinkTarget(anchor: HTMLAnchorElement, target: string): void {
  if (parseRef(target)) {
    anchor.setAttribute("data-ref", target.trim());
    anchor.setAttribute("href", "");
    return;
  }
  anchor.removeAttribute("data-ref");
  anchor.setAttribute("href", target);
}

// convertCreatedLinks fixes the anchors execCommand("createLink") made for
// an internal reference: the browser wrote the reference as href.
function convertCreatedLinks(editor: HTMLElement, target: string): void {
  if (!parseRef(target)) return;
  editor.querySelectorAll<HTMLAnchorElement>("a").forEach((anchor) => {
    if (anchor.getAttribute("href") === target.trim()) setLinkTarget(anchor, target);
  });
}

const iconFontURL = new URL("./ui/material-symbols-outlined.woff2", import.meta.url).href;
const blockTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre"]);
const toolbarActions = new Set([
  "undo", "redo", "format", "bold", "italic", "underline", "strike",
  "alignLeft", "alignCenter", "alignRight", "alignJustify",
  "orderedList", "bulletList", "outdent", "indent", "link", "internalLink",
  "unlink", "copy", "cut", "paste", "clear",
]);

export function parseWysiwygToolbar(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string" && toolbarActions.has(item))) {
    throw new Error(t("wysiwyg.toolbar_invalid"));
  }
  return value;
}

function installEditorStyles(doc: Document): void {
  if (doc.getElementById("tonkago-wysiwyg-style")) {
    return;
  }
  const style = doc.createElement("style");
  style.id = "tonkago-wysiwyg-style";
  style.textContent = `
    @font-face {
      font-family: "TonkaGo Material Symbols";
      font-style: normal;
      font-weight: 200;
      font-display: block;
      src: url("${iconFontURL}") format("woff2");
    }
    .tonkago-wysiwyg {
      color: #27343d;
      border: 1px solid #cbd4da;
      border-radius: 9px;
      background: #fff;
      box-shadow: 0 2px 8px rgb(21 36 45 / 8%);
      overflow: hidden;
      font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .tonkago-wysiwyg-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      min-height: 42px;
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8ec;
      background: #f7f9fa;
    }
    .tonkago-wysiwyg-toolbar[hidden] { display: none; }
    .tonkago-wysiwyg-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .tonkago-wysiwyg-separator {
      width: 1px;
      height: 22px;
      margin: 0 3px;
      background: #d7dfe4;
    }
    .tonkago-wysiwyg-toolbar button {
      display: inline-grid;
      place-items: center;
      width: 30px;
      height: 30px;
      padding: 0;
      color: #34444e;
      border: 1px solid transparent;
      border-radius: 5px;
      background: transparent;
      cursor: pointer;
    }
    .tonkago-wysiwyg-toolbar button:hover,
    .tonkago-wysiwyg-toolbar button:focus-visible {
      color: #0a6665;
      border-color: #b7d6d3;
      outline: none;
      background: #e8f3f1;
    }
    .tonkago-wysiwyg-toolbar button.is-active {
      color: #0a6665;
      border-color: #0e7c7b;
      background: #d9ecea;
    }
    .tonkago-wysiwyg-toolbar button:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .tonkago-wysiwyg-toolbar select {
      max-width: 190px;
      height: 30px;
      padding: 0 26px 0 9px;
      color: #34444e;
      border: 1px solid #d2dbe0;
      border-radius: 5px;
      background: #fff;
      font: inherit;
      font-size: 12px;
    }
    .tonkago-wysiwyg-icon {
      font-family: "TonkaGo Material Symbols";
      font-size: 19px;
      font-weight: 200;
      line-height: 1;
      font-feature-settings: "liga";
      font-variation-settings: "FILL" 0, "wght" 200, "GRAD" 0, "opsz" 24;
      white-space: nowrap;
    }
    .tonkago-wysiwyg-editor {
      min-height: 64px;
      padding: 10px 12px;
      color: inherit;
      background: #fff;
      font: inherit;
      line-height: 1.65;
      outline: none;
      overflow-wrap: anywhere;
    }
    .tonkago-wysiwyg-editor:focus {
      box-shadow: inset 0 0 0 2px rgb(14 124 123 / 18%);
    }
    .tonkago-wysiwyg-editor[data-placeholder]:empty::before {
      color: #8a969d;
      content: attr(data-placeholder);
      pointer-events: none;
    }
    .tonkago-wysiwyg-editor p { margin: 0 0 .65em; }
    .tonkago-wysiwyg-editor p:last-child { margin-bottom: 0; }
    .tonkago-wysiwyg-editor h1,
    .tonkago-wysiwyg-editor h2,
    .tonkago-wysiwyg-editor h3,
    .tonkago-wysiwyg-editor h4 { margin: .35em 0; line-height: 1.25; }
    .tonkago-wysiwyg-editor blockquote {
      margin: .75em 0;
      padding: .2em 0 .2em 12px;
      border-left: 3px solid #0e7c7b;
      color: #52636c;
    }
    .tonkago-wysiwyg-status {
      padding: 0 10px 5px;
      color: #9a3e25;
      font-size: 11px;
    }
    .tonkago-wysiwyg-status:empty { display: none; }
    .tonkago-wysiwyg-link-dialog {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 6px 0 2px;
      padding: 8px 10px;
      border: 1px solid #d0d7de;
      border-radius: 6px;
      background: #f8fafc;
      font-size: 12px;
    }
    .tonkago-wysiwyg-link-dialog[hidden] { display: none; }
    .tonkago-wysiwyg-link-dialog label {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .tonkago-wysiwyg-link-dialog label > span { min-width: 3.5em; color: #52636c; }
    .tonkago-wysiwyg-link-dialog input, .tonkago-wysiwyg-link-dialog select {
      flex: 1;
      min-width: 0;
      padding: 3px 6px;
      border: 1px solid #c3ccd4;
      border-radius: 4px;
      font: inherit;
    }
    .tonkago-wysiwyg-link-error { color: #9a3e25; margin: 0; }
    .tonkago-wysiwyg-link-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .tonkago-wysiwyg-link-spacer { flex: 1; }
    .tonkago-wysiwyg-inline-toolbar.tonkago-wysiwyg-no-toolbar {
      border: 0;
      box-shadow: none;
      background: transparent;
    }
    .tonkago-wysiwyg-inline-toolbar {
      position: fixed;
      z-index: 2147483640;
      box-sizing: border-box;
      max-width: calc(100vw - 16px);
      max-height: 40vh;
      overflow: auto;
    }
    .tonkago-wysiwyg-inline-editor {
      outline: 1px dashed #4a7c8f;
      outline-offset: 2px;
    }
    .tonkago-wysiwyg-inline-editor:focus { outline: 2px solid #4a7c8f; }
    .tonkago-wysiwyg-inline-editor[data-empty] {
      display: block;
      min-height: var(--tonkago-empty-height, 64px);
    }
    .tonkago-wysiwyg-inline-editor[data-placeholder]:empty::before {
      color: #8a969d;
      content: attr(data-placeholder);
      pointer-events: none;
    }
  `;
  doc.head.appendChild(style);
}

// isValidLinkTarget mirrors the core's link-field rules: absolute
// http(s) URLs, mailto/tel, site-relative paths, internal references
// (/_tonkago/...), bare relative paths and #anchors pass; scripts
// (javascript:, data:, vbscript:), protocol-relative URLs, spaces and
// control characters never do.
export function isValidLinkTarget(raw: string): boolean {
  const target = raw.trim();
  if (target === "" || /[\s\\\u0000-\u001f]/.test(target)) {
    return false;
  }
  if (parseRef(target)) {
    return true;
  }
  if (target.startsWith("#")) {
    return target.length > 1 ? /^#[A-Za-z][\w:.-]*$/.test(target) : true;
  }
  if (target.startsWith("/")) {
    return !target.startsWith("//");
  }
  if (/^(mailto|tel):/i.test(target)) {
    const rest = target.slice(target.indexOf(":") + 1);
    return rest.length > 0 && !/\s/.test(rest);
  }
  if (/^https?:\/\//i.test(target)) {
    try {
      const parsed = new URL(target);
      return parsed.hostname !== "";
    } catch {
      return false;
    }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
    return false;
  }
  // Bare relative path (no scheme): first segment must not look like
  // a protocol-relative host and the target must parse against a base.
  if (target.startsWith("//")) {
    return false;
  }
  try {
    new URL(target, "https://example.invalid/");
    return true;
  } catch {
    return false;
  }
}

export function buildWysiwygEditor(
  doc: Document,
  container: HTMLElement,
  value: string,
  onChange: (html: string) => void,
  placeholder: string,
  minHeight = "64px",
  styleTemplates: WysiwygStyle[] = [],
  selectInternalLink?: (onPick: (url: string) => void) => void,
  editorOptions?: { inline: boolean; toolbar?: string[]; placeholders?: boolean },
  onDropLinkTarget?: (kind: "document" | "asset", id: number) => Promise<{ href: string; label: string } | null>,
): { editor: HTMLElement; setHTML: (html: string) => void; destroy: () => void } {
  installEditorStyles(doc);
  const inline = editorOptions?.inline === true;

  const wrapper = doc.createElement("div");
  wrapper.className = inline ? "tonkago-wysiwyg tonkago-wysiwyg-inline-toolbar" : "tonkago-wysiwyg";
  wrapper.hidden = inline;

  const toolbar = doc.createElement("div");
  toolbar.className = "tonkago-wysiwyg-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", t("wysiwyg.format_text"));

  const editor = inline ? container : doc.createElement("div");
  editor.classList.add(inline ? "tonkago-wysiwyg-inline-editor" : "tonkago-wysiwyg-editor");
  editor.contentEditable = "true";
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-label", placeholder);
  editor.setAttribute("aria-multiline", "true");
  editor.setAttribute("data-placeholder", placeholder);
  editor.setAttribute("spellcheck", "true");
  const updateEmptyState = () => {
    if (inline) editor.toggleAttribute("data-empty", !editor.textContent?.trim() && !editor.querySelector("img,video,table,hr"));
  };
  if (inline) {
    // Hybrid email rows use zero-size type to remove gaps between columns.
    if (doc.defaultView?.getComputedStyle(editor).fontSize === "0px") editor.style.fontSize = "16px";
    editor.style.setProperty("--tonkago-empty-height", minHeight);
    updateEmptyState();
  } else {
    editor.style.minHeight = minHeight;
    editor.innerHTML = sanitizeRichText(value);
  }

  const status = doc.createElement("div");
  status.className = "tonkago-wysiwyg-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");

  let savedRange: Range | null = null;
  let emittedHTML = editor.innerHTML;
  const saveSelection = () => {
    const selection = doc.getSelection();
    if (selection?.rangeCount && selection.anchorNode && editor.contains(selection.anchorNode)) {
      savedRange = selection.getRangeAt(0).cloneRange();
    }
  };
  const restoreSelection = () => {
    if (!savedRange || !editor.contains(savedRange.commonAncestorContainer)) {
      editor.focus();
      return;
    }
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(savedRange);
  };
  const emitChange = () => {
    saveSelection();
    updateEmptyState();
    const html = editor.innerHTML;
    if (html !== emittedHTML) {
      emittedHTML = html;
      onChange(html);
    }
  };
  const run = (command: string, commandValue?: string) => {
    restoreSelection();
    doc.defaultView?.focus();
    doc.execCommand(command, false, commandValue);
    editor.focus();
    emitChange();
  };

  // Drop a document/asset from the tree onto the text: a selection
  // becomes the link text, without a selection the element's
  // name/key becomes the link text at the drop point.
  const dropTypes = (event: DragEvent) => {
    const types = event.dataTransfer?.types ?? [];
    if (types.includes("text/tonkago-document")) return { kind: "document" as const, type: "text/tonkago-document" };
    if (types.includes("text/tonkago-asset")) return { kind: "asset" as const, type: "text/tonkago-asset" };
    return null;
  };
  const onDragOver = (event: DragEvent) => {
    if (!onDropLinkTarget || !dropTypes(event)) return;
    event.preventDefault();
    // Tree drags run with effectAllowed "copyMove" — "link" would be
    // incompatible and the browser would refuse the drop outright.
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    editor.style.outline = "2px dashed #b86828";
    editor.style.outlineOffset = "3px";
  };
  const onDragLeave = () => {
    editor.style.outline = "";
    editor.style.outlineOffset = "";
  };
  const onDrop = (event: DragEvent) => {
    if (!onDropLinkTarget) return;
    const hit = dropTypes(event);
    if (!hit) return;
    const id = Number(event.dataTransfer?.getData(hit.type));
    if (!Number.isSafeInteger(id) || id < 1) return;
    event.preventDefault();
    editor.style.outline = "";
    editor.style.outlineOffset = "";
    void onDropLinkTarget(hit.kind, id).then((target) => {
      if (!target) return;
      const selection = doc.getSelection();
      const live = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
      const selectionRange =
        live && !live.collapsed && editor.contains(live.commonAncestorContainer)
          ? live
          : savedRange && !savedRange.collapsed && editor.contains(savedRange.commonAncestorContainer)
            ? savedRange
            : null;
      if (selectionRange) {
        // Markierter Text wird der Linktext (wie createLink im Toolbar-Pfad)
        doc.defaultView?.focus();
        selection?.removeAllRanges();
        selection?.addRange(selectionRange.cloneRange());
        doc.execCommand("createLink", false, target.href);
        convertCreatedLinks(editor, target.href);
        editor.focus();
        emitChange();
        return;
      }
      const caret = event.clientX !== undefined && "caretRangeFromPoint" in doc
        ? (doc as Document & { caretRangeFromPoint: (x: number, y: number) => Range | null }).caretRangeFromPoint(event.clientX, event.clientY)
        : null;
      const range = caret && editor.contains(caret.startContainer) ? caret : null;
      range?.deleteContents();
      const anchor = doc.createElement("a");
      setLinkTarget(anchor, target.href);
      anchor.textContent = target.label;
      if (range) {
        range.insertNode(anchor);
        const after = doc.createRange();
        after.setStartAfter(anchor);
        after.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(after);
      } else {
        editor.appendChild(anchor);
      }
      editor.focus();
      emitChange();
    });
  };
  if (onDropLinkTarget) {
    editor.addEventListener("dragover", onDragOver);
    editor.addEventListener("dragleave", onDragLeave);
    editor.addEventListener("drop", onDrop);
  }

  // Link dialog (editor-style): with the caret inside an existing
  // link it edits/removes that link; otherwise it creates one for
  // the selection (or at the caret with the typed text). Targets
  // validate strictly — invalid URLs never reach the document.
  const anchorAtSelection = (): HTMLAnchorElement | null => {
    const selection = doc.getSelection();
    const node = selection?.anchorNode ?? savedRange?.startContainer ?? null;
    let element = node?.nodeType === 1 ? (node as HTMLElement) : node?.parentElement ?? null;
    while (element && element !== editor) {
      if (element.tagName.toLowerCase() === "a") {
        return element as HTMLAnchorElement;
      }
      element = element.parentElement;
    }
    return null;
  };

  let editingAnchor: HTMLAnchorElement | null = null;
  const linkDialog = doc.createElement("div");
  linkDialog.className = "tonkago-wysiwyg-link-dialog";
  linkDialog.hidden = true;
  const linkField = (label: string) => {
    const row = doc.createElement("label");
    const caption = doc.createElement("span");
    caption.textContent = label;
    const input = doc.createElement("input");
    input.type = "text";
    row.append(caption, input);
    linkDialog.appendChild(row);
    return input;
  };
  const linkUrlInput = linkField("URL");
  const linkTextInput = linkField(t("link.text"));
  const linkTitleInput = linkField(t("link.title"));
  const targetRow = doc.createElement("label");
  const targetCaption = doc.createElement("span");
  targetCaption.textContent = t("link.target");
  const targetSelect = doc.createElement("select");
  for (const [value, label] of [["", "—"], ["_blank", t("wysiwyg.target_blank")], ["_self", t("wysiwyg.target_self")]] as const) {
    const option = doc.createElement("option");
    option.value = value;
    option.textContent = label;
    targetSelect.appendChild(option);
  }
  targetRow.append(targetCaption, targetSelect);
  linkDialog.appendChild(targetRow);
  const linkError = doc.createElement("p");
  linkError.className = "tonkago-wysiwyg-link-error";
  linkError.setAttribute("role", "alert");
  linkError.hidden = true;
  linkDialog.appendChild(linkError);
  const linkActions = doc.createElement("div");
  linkActions.className = "tonkago-wysiwyg-link-actions";
  const linkCancel = doc.createElement("button");
  linkCancel.type = "button";
  linkCancel.textContent = t("common.cancel");
  const linkRemove = doc.createElement("button");
  linkRemove.type = "button";
  linkRemove.textContent = t("wysiwyg.link_remove");
  const linkSpacer = doc.createElement("span");
  linkSpacer.className = "tonkago-wysiwyg-link-spacer";
  const linkApply = doc.createElement("button");
  linkApply.type = "button";
  linkApply.className = "tonkago-wysiwyg-command-primary";
  linkApply.textContent = t("wysiwyg.link_insert");
  linkActions.append(linkCancel, linkRemove, linkSpacer, linkApply);
  linkDialog.appendChild(linkActions);
  wrapper.appendChild(linkDialog);

  const openLinkDialog = () => {
    saveSelection();
    editingAnchor = anchorAtSelection();
    const selection = doc.getSelection();
    const range = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
    const selectedText =
      range && !range.collapsed && editor.contains(range.commonAncestorContainer) ? range.toString() : "";
    linkUrlInput.value = editingAnchor?.getAttribute("data-ref") || editingAnchor?.getAttribute("href") || "";
    linkTextInput.value = editingAnchor?.textContent ?? selectedText;
    linkTitleInput.value = editingAnchor?.getAttribute("title") ?? "";
    targetSelect.value = editingAnchor?.getAttribute("target") ?? "";
    linkRemove.hidden = editingAnchor === null;
    linkApply.textContent = editingAnchor ? t("common.apply") : t("wysiwyg.link_insert");
    linkError.hidden = true;
    linkDialog.hidden = false;
    linkUrlInput.focus();
    linkUrlInput.select();
  };
  const closeLinkDialog = () => {
    linkDialog.hidden = true;
    editingAnchor = null;
    editor.focus();
  };
  linkCancel.addEventListener("click", closeLinkDialog);
  linkRemove.addEventListener("click", () => {
    if (!editingAnchor) return;
    const parent = editingAnchor.parentNode;
    while (editingAnchor.firstChild) {
      parent?.insertBefore(editingAnchor.firstChild, editingAnchor);
    }
    parent?.removeChild(editingAnchor);
    closeLinkDialog();
    emitChange();
  });
  linkApply.addEventListener("click", () => {
    const url = linkUrlInput.value.trim();
    if (!isValidLinkTarget(url)) {
      linkError.hidden = false;
      linkError.textContent = t("wysiwyg.link_invalid_hint");
      linkUrlInput.focus();
      return;
    }
    const title = linkTitleInput.value.trim();
    const target = targetSelect.value;
    const text = linkTextInput.value;
    const applyAttrs = (anchor: HTMLAnchorElement) => {
      setLinkTarget(anchor, url);
      if (title) anchor.setAttribute("title", title);
      else anchor.removeAttribute("title");
      if (target) anchor.setAttribute("target", target);
      else anchor.removeAttribute("target");
    };
    if (editingAnchor) {
      applyAttrs(editingAnchor);
      if (text && text !== editingAnchor.textContent) {
        editingAnchor.textContent = text;
      }
    } else {
      restoreSelection();
      const live = doc.getSelection();
      const current = live && live.rangeCount ? live.getRangeAt(0) : null;
      const selectionRange =
        current && !current.collapsed && editor.contains(current.commonAncestorContainer)
          ? current
          : savedRange && !savedRange.collapsed && editor.contains(savedRange.commonAncestorContainer)
            ? savedRange
            : null;
      if (selectionRange) {
        if (text && text !== selectionRange.toString()) {
          const textNode = doc.createTextNode(text);
          const at = selectionRange.cloneRange();
          at.deleteContents();
          at.insertNode(textNode);
          const replaced = doc.createRange();
          replaced.setStart(textNode, 0);
          replaced.setEnd(textNode, text.length);
          live?.removeAllRanges();
          live?.addRange(replaced);
        }
        doc.execCommand("createLink", false, url);
        const created = anchorAtSelection();
        if (created) applyAttrs(created);
      } else {
        const anchor = doc.createElement("a");
        anchor.setAttribute("href", url);
        anchor.textContent = text || url;
        if (title) anchor.setAttribute("title", title);
        if (target) anchor.setAttribute("target", target);
        const caret =
          savedRange && editor.contains(savedRange.startContainer) ? savedRange.cloneRange() : null;
        if (caret) {
          caret.insertNode(anchor);
          const after = doc.createRange();
          after.setStartAfter(anchor);
          after.collapse(true);
          live?.removeAllRanges();
          live?.addRange(after);
        } else {
          editor.appendChild(anchor);
        }
      }
    }
    closeLinkDialog();
    emitChange();
  });
  const selectedBlock = (): HTMLElement | null => {
    const selection = doc.getSelection();
    let node = selection?.anchorNode ?? null;
    let element = node?.nodeType === 1 ? node as HTMLElement : node?.parentElement ?? null;
    while (element && element !== editor) {
      if (blockTags.has(element.tagName.toLowerCase())) {
        return element;
      }
      element = element.parentElement;
    }
    return null;
  };
  const applyBlock = (tag: string, className = "") => {
    if (!blockTags.has(tag)) {
      return;
    }
    restoreSelection();
    doc.execCommand("formatBlock", false, tag);
    editor.focus();
    const block = selectedBlock();
    if (block) {
      for (const style of styleTemplates) {
        block.classList.remove(style.class);
      }
      if (className) {
        block.classList.add(className);
      }
    }
    emitChange();
  };
  const createGroup = (): HTMLDivElement => {
    const group = doc.createElement("div");
    group.className = "tonkago-wysiwyg-group";
    toolbar.appendChild(group);
    return group;
  };
  const separator = () => {
    const item = doc.createElement("span");
    item.className = "tonkago-wysiwyg-separator";
    item.setAttribute("aria-hidden", "true");
    toolbar.appendChild(item);
  };
  const addButton = (group: HTMLElement, icon: string, title: string, action: () => void | Promise<void>, actionName = icon) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("data-wysiwyg-command", icon);
    button.dataset.wysiwygAction = actionName;
    const glyph = doc.createElement("span");
    glyph.className = "tonkago-wysiwyg-icon";
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = icon;
    button.appendChild(glyph);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      void action();
      editor.focus();
    });
    group.appendChild(button);
  };

  const historyGroup = createGroup();
  addButton(historyGroup, "undo", t("wysiwyg.undo"), () => run("undo"));
  addButton(historyGroup, "redo", t("wysiwyg.redo"), () => run("redo"));
  separator();

  const styleGroup = createGroup();
  const styleSelect = doc.createElement("select");
  styleSelect.dataset.wysiwygAction = "format";
  styleSelect.setAttribute("aria-label", t("wysiwyg.style"));
  styleSelect.title = t("wysiwyg.style");
  const options = [
    { value: "builtin:p", label: t("wysiwyg.paragraph"), tag: "p", className: "" },
    { value: "builtin:h2", label: t("wysiwyg.heading2"), tag: "h2", className: "" },
    { value: "builtin:h3", label: t("wysiwyg.heading3"), tag: "h3", className: "" },
    { value: "builtin:h4", label: t("wysiwyg.heading4"), tag: "h4", className: "" },
    { value: "builtin:blockquote", label: t("wysiwyg.quote"), tag: "blockquote", className: "" },
    { value: "builtin:pre", label: "Code", tag: "pre", className: "" },
  ];
  const placeholderOption = doc.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = t("wysiwyg.style");
  styleSelect.appendChild(placeholderOption);
  for (const option of options) {
    const element = doc.createElement("option");
    element.value = option.value;
    element.textContent = option.label;
    styleSelect.appendChild(element);
  }
  styleTemplates.forEach((style, index) => {
    const option = doc.createElement("option");
    option.value = `project:${index}`;
    option.textContent = style.label;
    styleSelect.appendChild(option);
  });
  styleSelect.addEventListener("change", () => {
    const [kind, value] = styleSelect.value.split(":");
    if (kind === "builtin" && value) {
      applyBlock(value);
    } else if (kind === "project") {
      const style = styleTemplates[Number(value)];
      if (style) {
        applyBlock(style.tag, style.class);
      }
    }
    styleSelect.value = "";
  });
  styleGroup.appendChild(styleSelect);
  separator();

  const textGroup = createGroup();
  addButton(textGroup, "format_bold", t("wysiwyg.bold"), () => run("bold"), "bold");
  addButton(textGroup, "format_italic", t("wysiwyg.italic"), () => run("italic"), "italic");
  addButton(textGroup, "format_underlined", t("wysiwyg.underline"), () => run("underline"), "underline");
  addButton(textGroup, "strikethrough_s", t("wysiwyg.strike"), () => run("strikeThrough"), "strike");
  separator();

  const alignmentGroup = createGroup();
  addButton(alignmentGroup, "format_align_left", t("wysiwyg.align_left"), () => run("justifyLeft"), "alignLeft");
  addButton(alignmentGroup, "format_align_center", t("wysiwyg.align_center"), () => run("justifyCenter"), "alignCenter");
  addButton(alignmentGroup, "format_align_right", t("wysiwyg.align_right"), () => run("justifyRight"), "alignRight");
  addButton(alignmentGroup, "format_align_justify", t("wysiwyg.align_justify"), () => run("justifyFull"), "alignJustify");
  separator();

  const listGroup = createGroup();
  addButton(listGroup, "format_list_numbered", t("wysiwyg.ordered_list"), () => run("insertOrderedList"), "orderedList");
  addButton(listGroup, "format_list_bulleted", t("wysiwyg.bullet_list"), () => run("insertUnorderedList"), "bulletList");
  addButton(listGroup, "format_indent_decrease", t("wysiwyg.outdent"), () => run("outdent"), "outdent");
  addButton(listGroup, "format_indent_increase", t("wysiwyg.indent"), () => run("indent"), "indent");
  separator();

  const linkGroup = createGroup();
  addButton(linkGroup, "link", t("wysiwyg.link_edit"), () => openLinkDialog(), "link");
  if (selectInternalLink) {
    addButton(linkGroup, "link", t("wysiwyg.link_internal"), () => {
      saveSelection();
      if (!savedRange || savedRange.collapsed) {
        status.textContent = t("wysiwyg.select_text_first");
        return;
      }
      status.textContent = "";
      selectInternalLink((url) => {
        if (!isValidLinkTarget(url)) {
          status.textContent = t("wysiwyg.link_invalid");
          return;
        }
        run("createLink", url);
        convertCreatedLinks(editor, url);
      });
    }, "internalLink");
  }
  addButton(linkGroup, "link_off", t("wysiwyg.link_remove"), () => run("unlink"), "unlink");
  separator();

  const clipboardGroup = createGroup();
  addButton(clipboardGroup, "content_copy", t("wysiwyg.copy_selection"), async () => {
    const copied = doc.execCommand("copy");
    if (copied) {
      status.textContent = t("wysiwyg.content_copied");
      return;
    }
    const text = doc.getSelection()?.toString() ?? "";
    if (!text) {
      status.textContent = t("wysiwyg.select_text_first");
      return;
    }
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) {
        status.textContent = t("wysiwyg.clipboard_unavailable");
        return;
      }
      await clipboard.writeText(text);
      status.textContent = t("wysiwyg.text_copied");
    } catch (error) {
      status.textContent = error instanceof Error ? t("wysiwyg.copy_failed", { error: error.message }) : t("wysiwyg.copy_impossible");
    }
  }, "copy");
  addButton(clipboardGroup, "cut", t("wysiwyg.cut_selection"), () => run("cut"));
  addButton(clipboardGroup, "content_paste", t("wysiwyg.paste_text"), async () => {
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) {
        status.textContent = t("wysiwyg.clipboard_unavailable_hint");
        return;
      }
      const text = await clipboard.readText();
      if (!text) {
        return;
      }
      restoreSelection();
      run("insertText", text);
      status.textContent = "";
    } catch (error) {
      status.textContent = error instanceof Error
        ? t("wysiwyg.clipboard_blocked", { error: error.message })
        : "Zwischenablage gesperrt — alternativ Strg+V verwenden.";
    }
  }, "paste");
  // Bundle WYSIWYG actions (declarative integration + native SDK):
  // one toolbar button per registration. The bundle endpoint
  // receives the selection and returns replacement HTML. The host
  // sanitizes declared action responses (htmlsan), and the studio
  // runs the same allowlist again right before insertion, so native
  // SDK actions are covered too — bundle HTML is never inserted raw.
  const bundleActions = useSdkStore.getState().wysiwygActions;
  if (bundleActions.length > 0) {
    separator();
    const bundleGroup = createGroup();
    for (const spec of bundleActions) {
      addButton(bundleGroup, spec.icon ?? "auto_awesome", spec.label, async () => {
        const selection = doc.getSelection();
        const selectedHTML = selection && selection.rangeCount && savedRange && !savedRange.collapsed
          ? savedRange.cloneContents()
          : null;
        const temp = doc.createElement("div");
        if (selectedHTML) temp.appendChild(selectedHTML);
        const input = {
          text: editor.innerText ?? "",
          selection: temp.innerHTML || (selection?.toString() ?? ""),
          field: "",
        };
        try {
          const replacement = await spec.run(input);
          if (typeof replacement !== "string" || replacement.length > 200_000) {
            status.textContent = t("wysiwyg.bundle_action_failed");
            return;
          }
          restoreSelection();
          doc.execCommand("insertHTML", false, sanitizeRichText(replacement));
          editor.focus();
          emitChange();
          status.textContent = "";
        } catch {
          status.textContent = t("wysiwyg.bundle_action_failed");
        }
      }, `bundle:${spec.key}`);
    }
  }

  // E-mail documents: insert {{ name }} placeholders that form and
  // bundle mails fill when sending (form fields, all_fields, date, …).
  if (editorOptions?.placeholders) {
    separator();
    const placeholderGroup = createGroup();
    addButton(placeholderGroup, "data_object", t("wysiwyg.placeholder_insert"), async () => {
      const name = (await uiPrompt(t("wysiwyg.placeholder_prompt"), "all_fields"))?.trim();
      if (!name) return;
      if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(name)) {
        status.textContent = t("wysiwyg.placeholder_invalid");
        return;
      }
      restoreSelection();
      run("insertText", `{{ ${name} }}`);
      editor.focus();
      emitChange();
      status.textContent = "";
    }, "placeholder");
  }

  addButton(clipboardGroup, "format_clear", t("wysiwyg.clear_format"), () => {
    restoreSelection();
    doc.execCommand("removeFormat");
    const block = selectedBlock();
    if (block) {
      for (const style of styleTemplates) {
        block.classList.remove(style.class);
      }
      block.style.textAlign = "";
    }
    editor.focus();
    emitChange();
  }, "clear");

  if (editorOptions?.toolbar !== undefined) {
    const enabled = new Set(editorOptions.toolbar);
    toolbar.querySelectorAll<HTMLElement>("[data-wysiwyg-action]").forEach((control) => {
      const action = control.dataset.wysiwygAction ?? "";
      if (action !== "placeholder" && !enabled.has(action)) control.remove();
    });
    toolbar.querySelectorAll<HTMLElement>(".tonkago-wysiwyg-group").forEach((group) => {
      if (!group.hasChildNodes()) group.remove();
    });
    toolbar.querySelectorAll(".tonkago-wysiwyg-separator").forEach((item) => item.remove());
    toolbar.querySelectorAll<HTMLElement>(".tonkago-wysiwyg-group").forEach((group, index) => {
      if (index === 0) return;
      const item = doc.createElement("span");
      item.className = "tonkago-wysiwyg-separator";
      item.setAttribute("aria-hidden", "true");
      toolbar.insertBefore(item, group);
    });
    if (!toolbar.querySelector("[data-wysiwyg-action]")) {
      toolbar.hidden = true;
      wrapper.classList.add("tonkago-wysiwyg-no-toolbar");
    }
  }

  const onSelectionChange = () => {
    saveSelection();
    // Link buttons reflect the caret: while inside a link the dialog
    // edits it (highlighted) and unlink is enabled; otherwise they
    // create a new link.
    const inLink = anchorAtSelection() !== null;
    toolbar.querySelectorAll<HTMLElement>("[data-wysiwyg-action='link']").forEach((button) => {
      button.classList.toggle("is-active", inLink);
      button.setAttribute("aria-pressed", String(inLink));
    });
    toolbar.querySelectorAll<HTMLButtonElement>("[data-wysiwyg-action='unlink']").forEach((button) => {
      button.disabled = !inLink;
    });
  };
  doc.addEventListener("selectionchange", onSelectionChange);
  editor.addEventListener("input", emitChange);

  wrapper.appendChild(toolbar);
  wrapper.appendChild(status);
  if (inline) {
    const positionToolbar = () => {
      if (wrapper.hidden) return;
      const rect = editor.getBoundingClientRect();
      const viewportHeight = doc.defaultView?.innerHeight ?? 0;
      const viewportWidth = doc.documentElement.clientWidth;
      const margin = 8;
      wrapper.style.left = `${margin}px`;
      wrapper.style.width = `${Math.min(rect.width, Math.max(0, viewportWidth - margin * 2))}px`;
      const toolbarRect = wrapper.getBoundingClientRect();
      const above = rect.top - toolbarRect.height - margin;
      const below = rect.bottom + margin;
      const top = above >= margin || below + toolbarRect.height > viewportHeight - margin
        ? above : below;
      wrapper.style.top = `${Math.max(margin, Math.min(top, viewportHeight - toolbarRect.height - margin))}px`;
      wrapper.style.left = `${Math.max(margin, Math.min(rect.left, viewportWidth - toolbarRect.width - margin))}px`;
    };
    const firstControl = toolbar.querySelector<HTMLElement>("[data-wysiwyg-action]");
    if (firstControl) editor.setAttribute("aria-keyshortcuts", "Alt+F10");
    editor.addEventListener("keydown", (event) => {
      if (firstControl && event.altKey && event.key === "F10") {
        event.preventDefault();
        wrapper.hidden = false;
        positionToolbar();
        firstControl.focus();
      }
    });
    toolbar.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        editor.focus();
      }
    });
    doc.addEventListener("focusin", (event) => {
      const target = event.target as Node | null;
      wrapper.hidden = !target || (!editor.contains(target) && !wrapper.contains(target));
      positionToolbar();
    });
    doc.defaultView?.addEventListener("blur", () => { wrapper.hidden = true; });
    doc.defaultView?.addEventListener("resize", positionToolbar);
    doc.addEventListener("scroll", positionToolbar, true);
    editor.addEventListener("input", positionToolbar);
    const resizeObserver = new ResizeObserver(positionToolbar);
    resizeObserver.observe(wrapper);
    resizeObserver.observe(editor);
    editor.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("a")) event.preventDefault();
    });
    editor.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain");
      if (!text) {
        status.textContent = t("wysiwyg.paste_empty");
        return;
      }
      if (!doc.execCommand("insertText", false, text)) {
        status.textContent = t("wysiwyg.paste_failed");
        return;
      }
      status.textContent = "";
      emitChange();
    });
    editor.addEventListener("drop", (event) => {
      event.preventDefault();
      wrapper.hidden = false;
      positionToolbar();
      status.textContent = t("wysiwyg.drop_hint");
    });
    doc.body.appendChild(wrapper);
  } else {
    wrapper.insertBefore(editor, status);
    container.appendChild(wrapper);
  }

  return {
    editor,
    setHTML: (html: string) => {
      editor.innerHTML = sanitizeRichText(html);
      updateEmptyState();
      emittedHTML = editor.innerHTML;
      savedRange = null;
    },
    destroy: () => {
      doc.removeEventListener("selectionchange", onSelectionChange);
      if (onDropLinkTarget) {
        editor.removeEventListener("dragover", onDragOver);
        editor.removeEventListener("dragleave", onDragLeave);
        editor.removeEventListener("drop", onDrop);
      }
    },
  };
}
