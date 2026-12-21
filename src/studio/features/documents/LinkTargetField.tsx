import { StudioInput } from "../../ui/StudioFormElements";
import { useId } from "react";

import { useT } from "../../i18n";
import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { Icon } from "../../ui/Icon";
import { pushErrorToast } from "../../ui/toastStore";
import { parseRef, refValue } from "../../linkRefs";

// isValidLinkTarget mirrors the server-side validation: internal
// references (document:<id>, asset:<id>), site-relative paths, http(s)
// absolute URLs and mailto/tel are accepted; everything else
// (javascript:, data:, whitespace) is not.
export function isValidLinkTarget(value: string): boolean {
  const text = value.trim();
  if (text === "") return true;
  if (text.length > 2048) return false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 32 || code === 127) return false;
  }
  if (parseRef(text)) return true;
  if (text.startsWith("/")) return true;
  try {
    const parsed = new URL(text);
    if (parsed.protocol === "mailto:" || parsed.protocol === "tel:") return parsed.pathname !== "";
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host !== "";
  } catch {
    return false;
  }
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSelectInternal?: (onPick: (url: string) => void) => void;
  ariaLabel?: string;
}

// LinkTargetField is the shared link-target input (link editable
// modal and image marker/hotspot URL): type a URL, drag a document
// or asset from the trees onto it, or pick one via the folder icon.
// Internal targets are stored as references (document:<id>,
// asset:<id>); the server resolves them to the current URL, so they
// follow moves and resolve on the right site in the multisite system.
export function LinkTargetField({ value, onChange, onSelectInternal, ariaLabel }: Props) {
  const t = useT();
  const hintId = useId();
  const invalid = value.trim() !== "" && !isValidLinkTarget(value);
  return (
    <div className="brick-setting-folder link-target-field"
      onDragOver={(event) => {
        if (!event.dataTransfer?.types.includes("text/tonkago-document") && !event.dataTransfer?.types.includes("text/tonkago-asset")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        event.currentTarget.style.outline = "2px dashed #b86828";
      }}
      onDragLeave={(event) => { event.currentTarget.style.outline = ""; }}
      onDrop={(event) => {
        event.preventDefault();
        event.currentTarget.style.outline = "";
        const docID = Number(event.dataTransfer?.getData("text/tonkago-document"));
        const assetID = Number(event.dataTransfer?.getData("text/tonkago-asset"));
        void (async () => {
          try {
            if (Number.isSafeInteger(docID) && docID >= 1) {
              const document = await getDocument(docID);
              if (document.type !== "document" && document.type !== "link") throw new Error(t("bricks.pick_page_or_link"));
              onChange(refValue("document", docID));
            } else if (Number.isSafeInteger(assetID) && assetID >= 1) {
              const asset = await getAsset(assetID);
              if (asset.type === "folder") throw new Error(t("documents.asset_folder_link_denied"));
              onChange(refValue("asset", assetID));
            }
          } catch (reason) {
            pushErrorToast(reason instanceof Error ? reason.message : t("documents.link_drop_failed"));
          }
        })();
      }}>
      <StudioInput aria-label={ariaLabel ?? t("common.path")} value={value} className={invalid ? "is-invalid" : undefined} aria-invalid={invalid || undefined} aria-describedby={invalid ? hintId : undefined} onChange={(event) => onChange(event.target.value)} />
      {onSelectInternal && (
        <button type="button" title={t("link.pick_internal")} aria-label={t("link.pick_internal")} onClick={() => onSelectInternal(onChange)}>
          <Icon name="folder_open" aria-hidden />
        </button>
      )}
      {invalid && (
        <span id={hintId} className="link-target-hint" role="alert">
          {t("documents.invalid_value", { name: t("common.path") })}
        </span>
      )}
    </div>
  );
}
