import { getAsset } from "../../../api/assets";
import { t } from "../../i18n";
import { uiAlert } from "../../ui/dialogs";
import type { EditableContext } from "./editableContext";
import { editorIcon, editorMenuButton } from "./editorChrome";
import { createMediaZone } from "./mediaZone";

// PDF: menu, drop zone and preview of the file.
export function attachPDFEditable({ doc, marker, name, value, patch }: EditableContext, pick: (onPick: (id: number) => void) => void) {
  marker.style.position = "relative";
  marker.style.display = "block";
  const zone = createMediaZone(doc, "upload_file", t("editor.drop_document_asset"));
  const status = doc.createElement("span");
  status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";
  const menuBtn = editorMenuButton(doc, { title: t("editor.pdf_options"), icon: "more_vert" });
  const menu = doc.createElement("div");
  menu.className = "tonkago-media-menu";
  const choose = doc.createElement("button");
  choose.type = "button";
  choose.append(editorIcon(doc, "search"), doc.createTextNode(t("redirects.search_placeholder")));
  choose.setAttribute("aria-label", t("selector.pick_pdf"));
  const clear = doc.createElement("button");
  clear.type = "button";
  clear.append(editorIcon(doc, "delete"), doc.createTextNode(t("editor.clear")));
  clear.setAttribute("aria-label", t("editor.pdf_remove"));
  menu.append(choose, clear);
  const preview = doc.createElement("object");
  preview.type = "application/pdf";
  preview.setAttribute("aria-label", t("documents.pdf_preview_aria", { name: name }));
  preview.style.cssText = "width:100%;height:400px;border:1px solid #d8d3c8;border-radius:4px;margin-top:6px;";
  const show = (assetID: string) => {
    marker.setAttribute("data-tonkago-value", assetID);
    const empty = !assetID;
    zone.hidden = !empty;
    status.hidden = empty;
    status.textContent = assetID ? `PDF #${assetID}` : t("editor.pdf_none");
    clear.disabled = empty;
    preview.hidden = empty;
    if (assetID) preview.data = `/admin/api/v1/assets/${encodeURIComponent(assetID)}/content`;
    else preview.removeAttribute("data");
  };
  show(value);
  const openPDFSelector = () => {
    pick((id: number) => {
      const assetID = String(id);
      show(assetID);
      patch({ asset_id: assetID });
    });
  };
  zone.addEventListener("click", openPDFSelector);
  marker.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("text/tonkago-asset")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    marker.style.outline = "2px dashed #b86828";
  });
  marker.addEventListener("dragleave", () => {
    marker.style.outline = "";
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.style.outline = "";
    const id = Number(event.dataTransfer?.getData("text/tonkago-asset"));
    if (!Number.isSafeInteger(id) || id < 1) return;
    void getAsset(id).then((asset) => {
      if (asset.type !== "document" || asset.mime_type !== "application/pdf") throw new Error(t("bricks.pick_pdf"));
      show(String(id));
      patch({ asset_id: String(id) });
    }).catch((error: unknown) => {
      void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.pdf_drop_failed") });
    });
  });
  choose.addEventListener("click", () => {
    menu.dataset.open = "false";
    openPDFSelector();
  });
  clear.addEventListener("click", () => {
    menu.dataset.open = "false";
    show("");
    patch({ asset_id: "" });
  });
  menuBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
  });
  // The server template already rendered its own <object> for
  // the filled state; the editor preview below replaces it
  // (otherwise the PDF shows twice).
  marker.querySelectorAll("object").forEach((element) => element.remove());
  marker.append(zone, status, menuBtn, menu, preview);
}
