import { getDocument } from "../../../api/documents";
import { t } from "../../i18n";
import { uiAlert } from "../../ui/dialogs";
import type { EditableContext } from "./editableContext";
import { editorIcon, editorMenuButton } from "./editorChrome";
import { createMediaZone } from "./mediaZone";

// Snippet: menu, drop zone and the preview rendered by the server.
export function attachSnippetEditable({ doc, marker, value, patch }: EditableContext, pick: (onPick: (id: number) => void) => void) {
  marker.style.position = "relative";
  marker.style.display = "block";
  const zone = createMediaZone(doc, "widgets", t("editor.drop_snippet"));
  const status = doc.createElement("span");
  status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
  const menuBtn = editorMenuButton(doc, { title: t("editor.snippet_options"), icon: "more_vert" });
  menuBtn.setAttribute("aria-label", t("editor.snippet_options"));
  const menu = doc.createElement("div");
  menu.className = "tonkago-media-menu";
  const choose = doc.createElement("button");
  choose.type = "button";
  choose.append(editorIcon(doc, "search"), doc.createTextNode(t("redirects.search_placeholder")));
  choose.setAttribute("aria-label", t("selector.pick_snippet"));
  const clear = doc.createElement("button");
  clear.type = "button";
  clear.append(editorIcon(doc, "delete"), doc.createTextNode(t("editor.clear")));
  clear.setAttribute("aria-label", t("editor.snippet_remove"));
  menu.append(choose, clear);
  // The server rendered the saved snippet. It is a read-only preview and
  // only valid until another snippet is chosen or the field is cleared.
  const preview = doc.createElement("div");
  preview.setAttribute("inert", "");
  const nameChip = marker.querySelector(":scope > .tonkago-editable-label");
  preview.append(...[...marker.childNodes].filter((node) => node !== nameChip));
  // Without a visible target the server only prints the ID, like the status line.
  const hasPreview = preview.textContent?.trim() !== `Snippet #${value}`;
  const show = (id: string) => {
    marker.setAttribute("data-tonkago-value", id);
    const empty = !id;
    zone.hidden = !empty;
    preview.hidden = empty || id !== value || !hasPreview;
    status.hidden = empty;
    status.textContent = id ? `Snippet #${id}` : t("editor.snippet_none");
    clear.disabled = empty;
  };
  show(value);
  const openSnippetSelector = () => {
    pick((id: number) => {
      const targetID = String(id);
      show(targetID);
      patch({ document_id: targetID });
    });
  };
  zone.addEventListener("click", openSnippetSelector);
  // Drag a snippet document from the document tree onto the zone
  // (editor-style): same validation as the picker (only snippet
  // documents), stored as document_id like the selection.
  const snippetDragOver = (event: DragEvent) => {
    if (!event.dataTransfer?.types.includes("text/tonkago-document")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    marker.style.outline = "2px dashed #b86828";
    marker.style.outlineOffset = "3px";
  };
  marker.addEventListener("dragover", snippetDragOver);
  marker.addEventListener("dragleave", () => {
    marker.style.outline = "";
    marker.style.outlineOffset = "";
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.style.outline = "";
    marker.style.outlineOffset = "";
    if (!event.dataTransfer?.types.includes("text/tonkago-document")) return;
    const id = Number(event.dataTransfer.getData("text/tonkago-document"));
    if (!Number.isSafeInteger(id) || id < 1) return;
    void getDocument(id).then((document) => {
      if (document.type !== "snippet") throw new Error(t("bricks.pick_snippet"));
      show(String(id));
      patch({ document_id: String(id) });
    }).catch((error: unknown) => {
      void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.snippet_drop_failed") });
    });
  });
  choose.addEventListener("click", () => {
    menu.dataset.open = "false";
    openSnippetSelector();
  });
  clear.addEventListener("click", () => {
    menu.dataset.open = "false";
    show("");
    patch({ document_id: "" });
  });
  menuBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
  });
  marker.append(zone, preview, status, menuBtn, menu);
}
