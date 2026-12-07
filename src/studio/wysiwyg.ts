// Wysiwyg editor helpers for the iframe layout editor (ReferenceCMS-style
// rich text editing with a Quill-like toolbar): contentEditable block
// plus command buttons. Vanilla DOM — the editor runs inside the
// preview iframe, values flow through onEditableChange/patchBrick.

export interface WysiwygCommands {
  undo: () => void;
  redo: () => void;
  heading: (level: number) => void;
  paragraph: () => void;
  bold: () => void;
  italic: () => void;
  align: (where: "left" | "center" | "right") => void;
  ordered: () => void;
  bullet: () => void;
  outdent: () => void;
  indent: () => void;
  quote: () => void;
  link: () => void;
  unlink: () => void;
  clean: () => void;
}

// buildWysiwygEditor attaches a toolbar + contentEditable to one
// container. onChange receives the sanitized-on-save HTML as it is
// typed; the server enforces the allowlist again on every save.
export function buildWysiwygEditor(
  doc: Document,
  container: HTMLElement,
  value: string,
  onChange: (html: string) => void,
  placeholder: string,
  minHeight = "64px",
): { editor: HTMLElement; setHTML: (html: string) => void } {
  const wrapper = doc.createElement("div");
  wrapper.className = "tonkago-wysiwyg";

  const toolbar = doc.createElement("div");
  toolbar.className = "tonkago-wysiwyg-toolbar";

  const editor = doc.createElement("div");
  editor.className = "tonkago-wysiwyg-editor";
  editor.contentEditable = "true";
  editor.setAttribute("data-placeholder", placeholder);
  editor.style.minHeight = minHeight;
  editor.innerHTML = value;

  const run = (command: string, commandValue?: string) => {
    doc.defaultView?.focus();
    doc.execCommand(command, false, commandValue);
    editor.focus();
    onChange(editor.innerHTML);
  };

  const commands: WysiwygCommands = {
    undo: () => run("undo"),
    redo: () => run("redo"),
    heading: (level) => run("formatBlock", `h${level}`),
    paragraph: () => run("formatBlock", "p"),
    bold: () => run("bold"),
    italic: () => run("italic"),
    align: (where) => run(`justify${where.charAt(0).toUpperCase()}${where.slice(1)}`),
    ordered: () => run("insertOrderedList"),
    bullet: () => run("insertUnorderedList"),
    outdent: () => run("outdent"),
    indent: () => run("indent"),
    quote: () => run("formatBlock", "blockquote"),
    link: () => {
      const url = doc.defaultView?.prompt("Link-Ziel (https:// …):", "https://");
      if (url && url !== "https://") {
        run("createLink", url);
      }
    },
    unlink: () => run("unlink"),
    clean: () => run("removeFormat"),
  };

  type ToolbarButton = { label: string; title: string; action: () => void };
  const buttons: ToolbarButton[] = [
    { label: "↺", title: "Rückgängig", action: commands.undo },
    { label: "↻", title: "Wiederholen", action: commands.redo },
    { label: "T", title: "Absatz", action: commands.paragraph },
    { label: "H2", title: "Überschrift 2", action: () => commands.heading(2) },
    { label: "H3", title: "Überschrift 3", action: () => commands.heading(3) },
    { label: "B", title: "Fett", action: commands.bold },
    { label: "I", title: "Kursiv", action: commands.italic },
    { label: "⬅", title: "Linksbündig", action: () => commands.align("left") },
    { label: "↔", title: "Zentrieren", action: () => commands.align("center") },
    { label: "➡", title: "Rechtsbündig", action: () => commands.align("right") },
    { label: "1.", title: "Nummerierte Liste", action: commands.ordered },
    { label: "•", title: "Aufzählung", action: commands.bullet },
    { label: "⇤", title: "Einzug zurück", action: commands.outdent },
    { label: "⇥", title: "Einzug", action: commands.indent },
    { label: "❝", title: "Zitat", action: commands.quote },
    { label: "🔗", title: "Link einfügen", action: commands.link },
    { label: "✗🔗", title: "Link entfernen", action: commands.unlink },
    { label: "⌫", title: "Formatierung entfernen", action: commands.clean },
  ];
  for (const entry of buttons) {
    const button = doc.createElement("button");
    button.type = "button";
    button.textContent = entry.label;
    button.title = entry.title;
    // mousedown keeps the text selection inside the contentEditable.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      entry.action();
      editor.focus();
    });
    toolbar.appendChild(button);
  }

  let debounceTimer = 0;
  editor.addEventListener("input", () => {
    if (debounceTimer) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => onChange(editor.innerHTML), 300);
  });

  wrapper.appendChild(toolbar);
  wrapper.appendChild(editor);
  container.appendChild(wrapper);

  return { editor, setHTML: (html: string) => { editor.innerHTML = html; } };
}
