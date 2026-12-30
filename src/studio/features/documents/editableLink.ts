import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { t } from "../../i18n";
import { refValue } from "../../linkRefs";
import { uiAlert } from "../../ui/dialogs";
import type { EditableContext } from "./editableContext";
import { editorIcon } from "./editorChrome";
import { parseInternalTarget } from "./iframeEditableHelpers";
import type { LinkEditState } from "./iframeLayoutTypes";
import { readLinkValues } from "./LinkEditModal";

interface LinkHost {
  placeholder: string;
  edit: (state: LinkEditState) => void;
  openTarget: (kind: "document" | "asset", id: number) => void;
}

// Link: buttons to open and edit the target, and a drop target.
export function attachLinkEditable({ doc, marker, patch }: EditableContext, host: LinkHost) {
  // The rendered anchor stays as the visual; two icon buttons
  // follow it: open the internal target and edit the link.
  const controls = doc.createElement("span");
  controls.className = "tonkago-link-controls";
  const iconButton = (title: string, iconText: string, onClick: () => void) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "tonkago-editor-icon-btn";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.appendChild(editorIcon(doc, iconText));
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    controls.appendChild(button);
    return button;
  };
  const openTarget = iconButton(t("editor.open_internal_target"),
    "folder-open", () => {
      const internal = parseInternalTarget(marker.getAttribute("data-tonkago-target") ?? "");
      if (internal) host.openTarget(internal.kind, internal.id);
    });
  iconButton(t("link.edit_title"), "pencil", () => {
    let current: unknown = null;
    try {
      current = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "null");
    } catch {
      current = null;
    }
    const values = readLinkValues(current);
    values.label = marker.getAttribute("data-tonkago-value") ?? values.label;
    values.target = marker.getAttribute("data-tonkago-target") ?? values.target;
    host.edit({
      values,
      apply: (next) => {
        marker.setAttribute("data-tonkago-value", next.label);
        marker.setAttribute("data-tonkago-target", next.target);
        marker.setAttribute("data-tonkago-data", JSON.stringify(next));
        let anchor = marker.querySelector("a");
        if (!anchor) {
          marker.querySelector(".tonkago-link-empty")?.remove();
          anchor = doc.createElement("a");
          marker.insertBefore(anchor, controls);
        }
        anchor.textContent = next.label || next.target;
        const query = next.parameters.replace(/^[?]/, "");
        const hash = next.anchor.replace(/^#/, "");
        anchor.setAttribute("href", next.target + (query ? `?${query}` : "") + (hash ? `#${hash}` : ""));
        const optional: [string, string][] = [
          ["target", next.window], ["title", next.title], ["accesskey", next.accesskey],
          ["rel", next.rel], ["tabindex", next.tabindex],
        ];
        for (const [attribute, value] of optional) {
          if (value) anchor.setAttribute(attribute, value);
          else anchor.removeAttribute(attribute);
        }
        syncControls();
        patch({ ...next });
      },
    });
  });
  const syncControls = () => {
    openTarget.style.display = parseInternalTarget(marker.getAttribute("data-tonkago-target") ?? "") ? "" : "none";
    if (!marker.querySelector("a") && !marker.querySelector(".tonkago-link-empty")) {
      const empty = doc.createElement("span");
      empty.className = "tonkago-link-empty";
      empty.textContent = host.placeholder || "Link";
      marker.insertBefore(empty, controls);
    }
  };
  marker.addEventListener("click", (event) => {
    if ((event.target as Element).closest("a")) event.preventDefault();
  });
  // Drag an internal element (document/asset) from a tree onto the
  // link, like the ReferenceInput drop fields: the target is filled
  // with the same internal URL the picker writes, validated the
  // same way. External https:// targets stay typed in the modal.
  const dropKind = (types: readonly string[]): "document" | "asset" | null =>
    types.includes("text/tonkago-document") ? "document"
      : types.includes("text/tonkago-asset") ? "asset" : null;
  const applyDroppedTarget = (target: string) => {
    let current: unknown = null;
    try {
      current = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "null");
    } catch {
      current = null;
    }
    const next = readLinkValues(current);
    next.label = marker.getAttribute("data-tonkago-value") ?? next.label;
    next.target = target;
    marker.setAttribute("data-tonkago-target", target);
    marker.setAttribute("data-tonkago-data", JSON.stringify(next));
    let anchor = marker.querySelector("a");
    if (!anchor) {
      marker.querySelector(".tonkago-link-empty")?.remove();
      anchor = doc.createElement("a");
      marker.insertBefore(anchor, controls);
    }
    if (!next.label) {
      anchor.textContent = target;
      marker.setAttribute("data-tonkago-value", target);
    }
    const query = next.parameters.replace(/^[?]/, "");
    const hash = next.anchor.replace(/^#/, "");
    anchor.setAttribute("href", target + (query ? `?${query}` : "") + (hash ? `#${hash}` : ""));
    syncControls();
    patch({ ...next, label: marker.getAttribute("data-tonkago-value") ?? next.label, target });
  };
  marker.addEventListener("dragover", (event) => {
    if (!dropKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [])) return;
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
    const droppedKind = dropKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : []);
    if (!droppedKind || !event.dataTransfer) return;
    const id = Number(event.dataTransfer.getData(`text/tonkago-${droppedKind}`));
    if (!Number.isSafeInteger(id) || id < 1) return;
    void (async () => {
      try {
        if (droppedKind === "document") {
          const document = await getDocument(id);
          if (document.type !== "document" && document.type !== "link") throw new Error(t("bricks.pick_page_or_link"));
          applyDroppedTarget(refValue("document", id));
        } else {
          const asset = await getAsset(id);
          if (asset.type === "folder") throw new Error(t("documents.asset_folder_link_denied"));
          applyDroppedTarget(refValue("asset", id));
        }
      } catch (error) {
        void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("documents.link_drop_failed") });
      }
    })();
  });
  marker.appendChild(controls);
  syncControls();
}
