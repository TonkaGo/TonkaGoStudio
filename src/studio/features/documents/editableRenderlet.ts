import { getDocument } from "../../../api/documents";
import { getObject } from "../../../api/endpoints";
import { t } from "../../i18n";
import { uiAlert } from "../../ui/dialogs";
import type { EditableContext } from "./editableContext";
import { createMediaZone } from "./mediaZone";

// Renderlet: takes a page or an object from the trees.
export function attachRenderletEditable({ doc, marker, name, value, patch }: EditableContext) {
  marker.title = `Renderlet: ${name}`;
  marker.dataset.tonkagoRenderlet = "true";
  marker.style.position = "relative";
  marker.style.display = "block";
  const zone = createMediaZone(doc, "widgets", t("editor.drop_element"));
  const status = doc.createElement("span");
  status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
  let elementID = value;
  const showRenderlet = (id: string, label: string) => {
    elementID = id;
    marker.setAttribute("data-tonkago-value", id);
    const empty = !id;
    zone.hidden = !empty;
    status.hidden = empty;
    status.textContent = label;
  };
  showRenderlet(elementID, elementID ? `Element #${elementID}` : "");
  const renderletKind = (types: readonly string[]): "document" | "object" | null =>
    types.includes("text/tonkago-document") ? "document"
      : types.includes("text/tonkago-object") ? "object" : null;
  marker.addEventListener("dragover", (event) => {
    if (!renderletKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [])) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    marker.style.outline = "2px dashed #b86828";
    marker.style.outlineOffset = "3px";
  });
  marker.addEventListener("dragleave", () => {
    marker.style.outline = "";
    marker.style.outlineOffset = "";
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.style.outline = "";
    marker.style.outlineOffset = "";
    const droppedKind = renderletKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : []);
    if (!droppedKind || !event.dataTransfer) return;
    const id = Number(event.dataTransfer.getData(`text/tonkago-${droppedKind}`));
    if (!Number.isSafeInteger(id) || id < 1) return;
    void (async () => {
      try {
        if (droppedKind === "document") {
          const document = await getDocument(id);
          if (document.type === "folder") throw new Error(t("bricks.pick_not_folder"));
          showRenderlet(String(document.id), `${document.type} ${document.path}`);
          patch({ document_id: String(document.id) });
        } else {
          const detail = await getObject(id);
          if (detail.object.type === "folder") throw new Error(t("bricks.pick_not_folder"));
          showRenderlet(String(detail.object.id), t("editor.object_label", { path: detail.object.path }));
          patch({ object_id: String(detail.object.id) });
        }
      } catch (error) {
        void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.renderlet_drop_failed") });
      }
    })();
  });
  marker.replaceChildren(zone, status);
}
