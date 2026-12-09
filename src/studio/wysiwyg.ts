import type { WysiwygStyle } from "../api/documents";

const iconFontURL = new URL("./ui/material-symbols-subset.woff2", import.meta.url).href;
const blockTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre"]);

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
    .tonkago-wysiwyg-inline-toolbar {
      position: fixed;
      z-index: 2147483640;
      bottom: 8px;
      left: 8px;
      width: max-content;
      max-width: calc(100vw - 16px);
      max-height: 40vh;
      overflow: auto;
    }
    .tonkago-wysiwyg-inline-editor {
      outline: 1px dashed #4a7c8f;
      outline-offset: 2px;
    }
    .tonkago-wysiwyg-inline-editor:focus { outline: 2px solid #4a7c8f; }
    .tonkago-wysiwyg-inline-editor:empty { min-height: 1em; }
    .tonkago-wysiwyg-inline-editor[data-placeholder]:empty::before {
      color: #8a969d;
      content: attr(data-placeholder);
      pointer-events: none;
    }
  `;
  doc.head.appendChild(style);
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
  editorOptions?: { inline: boolean },
): { editor: HTMLElement; setHTML: (html: string) => void } {
  installEditorStyles(doc);
  const inline = editorOptions?.inline === true;

  const wrapper = doc.createElement("div");
  wrapper.className = inline ? "tonkago-wysiwyg tonkago-wysiwyg-inline-toolbar" : "tonkago-wysiwyg";
  wrapper.hidden = inline;

  const toolbar = doc.createElement("div");
  toolbar.className = "tonkago-wysiwyg-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Text formatieren");

  const editor = inline ? container : doc.createElement("div");
  editor.classList.add(inline ? "tonkago-wysiwyg-inline-editor" : "tonkago-wysiwyg-editor");
  editor.contentEditable = "true";
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-label", placeholder);
  editor.setAttribute("aria-multiline", "true");
  editor.setAttribute("data-placeholder", placeholder);
  editor.setAttribute("spellcheck", "true");
  if (!inline) {
    editor.style.minHeight = minHeight;
    editor.innerHTML = value;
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
  const addButton = (group: HTMLElement, icon: string, title: string, action: () => void | Promise<void>) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.setAttribute("data-wysiwyg-command", icon);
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
  addButton(historyGroup, "undo", "Rückgängig", () => run("undo"));
  addButton(historyGroup, "redo", "Wiederholen", () => run("redo"));
  separator();

  const styleGroup = createGroup();
  const styleSelect = doc.createElement("select");
  styleSelect.setAttribute("aria-label", "Formatvorlage");
  styleSelect.title = "Formatvorlage";
  const options = [
    { value: "builtin:p", label: "Absatz", tag: "p", className: "" },
    { value: "builtin:h2", label: "Überschrift 2", tag: "h2", className: "" },
    { value: "builtin:h3", label: "Überschrift 3", tag: "h3", className: "" },
    { value: "builtin:h4", label: "Überschrift 4", tag: "h4", className: "" },
    { value: "builtin:blockquote", label: "Zitat", tag: "blockquote", className: "" },
    { value: "builtin:pre", label: "Code", tag: "pre", className: "" },
  ];
  const placeholderOption = doc.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = "Formatvorlage";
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
  addButton(textGroup, "format_bold", "Fett", () => run("bold"));
  addButton(textGroup, "format_italic", "Kursiv", () => run("italic"));
  addButton(textGroup, "format_underlined", "Unterstrichen", () => run("underline"));
  addButton(textGroup, "strikethrough_s", "Durchgestrichen", () => run("strikeThrough"));
  separator();

  const alignmentGroup = createGroup();
  addButton(alignmentGroup, "format_align_left", "Linksbündig", () => run("justifyLeft"));
  addButton(alignmentGroup, "format_align_center", "Zentriert", () => run("justifyCenter"));
  addButton(alignmentGroup, "format_align_right", "Rechtsbündig", () => run("justifyRight"));
  addButton(alignmentGroup, "format_align_justify", "Blocksatz", () => run("justifyFull"));
  separator();

  const listGroup = createGroup();
  addButton(listGroup, "format_list_numbered", "Nummerierte Liste", () => run("insertOrderedList"));
  addButton(listGroup, "format_list_bulleted", "Aufzählung", () => run("insertUnorderedList"));
  addButton(listGroup, "format_indent_decrease", "Einzug verkleinern", () => run("outdent"));
  addButton(listGroup, "format_indent_increase", "Einzug vergrößern", () => run("indent"));
  separator();

  const linkGroup = createGroup();
  addButton(linkGroup, "link", "Link einfügen", () => {
    const url = doc.defaultView?.prompt("Link-Ziel (https:// …):", "https://");
    if (url && url !== "https://") {
      run("createLink", url);
    }
  });
  if (selectInternalLink) {
    addButton(linkGroup, "link", "Internen Link auswählen", () => {
      saveSelection();
      if (!savedRange || savedRange.collapsed) {
        status.textContent = "Bitte zuerst Text markieren.";
        return;
      }
      status.textContent = "";
      selectInternalLink((url) => run("createLink", url));
    });
  }
  addButton(linkGroup, "link_off", "Link entfernen", () => run("unlink"));
  separator();

  const clipboardGroup = createGroup();
  addButton(clipboardGroup, "content_copy", "Markierung kopieren", async () => {
    const copied = doc.execCommand("copy");
    if (copied) {
      status.textContent = "Inhalt kopiert.";
      return;
    }
    const text = doc.getSelection()?.toString() ?? "";
    if (!text) {
      status.textContent = "Bitte zuerst Text markieren.";
      return;
    }
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) {
        status.textContent = "Zwischenablage nicht verfügbar.";
        return;
      }
      await clipboard.writeText(text);
      status.textContent = "Text kopiert.";
    } catch (error) {
      status.textContent = error instanceof Error ? `Kopieren nicht möglich: ${error.message}` : "Kopieren nicht möglich.";
    }
  });
  addButton(clipboardGroup, "cut", "Markierung ausschneiden", () => run("cut"));
  addButton(clipboardGroup, "content_paste", "Als Text einfügen", async () => {
    try {
      const clipboard = doc.defaultView?.navigator.clipboard;
      if (!clipboard) {
        status.textContent = "Zwischenablage nicht verfügbar — alternativ Strg+V verwenden.";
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
        ? `Zwischenablage gesperrt: ${error.message} — alternativ Strg+V verwenden.`
        : "Zwischenablage gesperrt — alternativ Strg+V verwenden.";
    }
  });
  addButton(clipboardGroup, "format_clear", "Formatierung entfernen", () => {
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
  });

  doc.addEventListener("selectionchange", saveSelection);
  editor.addEventListener("input", emitChange);

  wrapper.appendChild(toolbar);
  wrapper.appendChild(status);
  if (inline) {
    const positionToolbar = () => {
      if (wrapper.hidden) return;
      const rect = editor.getBoundingClientRect();
      const viewportHeight = doc.defaultView?.innerHeight ?? 0;
      const below = rect.top + rect.height / 2 < viewportHeight / 2;
      wrapper.style.top = below ? "auto" : "8px";
      wrapper.style.bottom = below ? "8px" : "auto";
    };
    editor.setAttribute("aria-keyshortcuts", "Alt+F10");
    editor.addEventListener("keydown", (event) => {
      if (event.altKey && event.key === "F10") {
        event.preventDefault();
        wrapper.hidden = false;
        positionToolbar();
        toolbar.querySelector<HTMLButtonElement>("button")?.focus();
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
    editor.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      if (target?.closest("a")) event.preventDefault();
    });
    editor.addEventListener("paste", (event) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain");
      if (!text) {
        status.textContent = "Es konnte kein Text aus der Zwischenablage eingefügt werden.";
        return;
      }
      if (!doc.execCommand("insertText", false, text)) {
        status.textContent = "Text konnte nicht eingefügt werden.";
        return;
      }
      status.textContent = "";
      emitChange();
    });
    editor.addEventListener("drop", (event) => {
      event.preventDefault();
      wrapper.hidden = false;
      positionToolbar();
      status.textContent = "Bitte Text über die Zwischenablage einfügen.";
    });
    doc.body.appendChild(wrapper);
  } else {
    wrapper.insertBefore(editor, status);
    container.appendChild(wrapper);
  }

  return {
    editor,
    setHTML: (html: string) => {
      editor.innerHTML = html;
      emittedHTML = editor.innerHTML;
      savedRange = null;
    },
  };
}
