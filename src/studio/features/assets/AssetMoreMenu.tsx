// AssetMoreMenu: the footer "Mehr" popover of the asset editor —
// the flat counterpart to DocumentMoreMenu (same classes/styles
// from _action-footer.scss, opens upward above the footer). Items
// mirror the ReferenceCMS asset menu: rename, delete, upload new
// version, download, clear preview images, share via notification.
import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { assetContentURL, type Asset } from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { Icon } from "../../ui/Icon";
import {
  pickAndReplaceAsset,
  clearAssetThumbnailsWithFeedback,
  ShareAssetDialog,
} from "../../shared/assetActions";

interface Props {
  asset: Asset;
  onRename: () => void;
  onDelete: () => void;
  onChanged: () => void;
}

export function AssetMoreMenu({ asset, onRename, onDelete, onChanged }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [open, setOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={rootRef} className="document-more-menu document-more-root asset-more-root">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {t("documents.more")} <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>

      {open && (
        <div className="document-more-popover" role="menu">
          <button type="button" className="document-more-item" onClick={run(onRename)}>
            <Icon name="edit" aria-hidden /> {t("common.rename")}
          </button>
          <button type="button" className="document-more-item" onClick={run(onDelete)}>
            <Icon name="delete" aria-hidden /> {t("common.delete")}
          </button>
          {asset.type !== "folder" && (
            <>
              <button
                type="button"
                className="document-more-item"
                onClick={run(() => {
                  void pickAndReplaceAsset(asset).then((ok) => {
                    if (ok) {
                      onChanged();
                    }
                  });
                })}
              >
                <Icon name="upload" aria-hidden /> {t("assets.upload_new_version")}
              </button>
              <button
                type="button"
                className="document-more-item"
                onClick={run(() => window.open(`${assetContentURL(asset.id)}?download=1`, "_blank", "noopener"))}
              >
                <Icon name="download" aria-hidden /> {t("assets.download")}
              </button>
            </>
          )}
          {(asset.type === "image" || asset.type === "video") && (
            <button
              type="button"
              className="document-more-item"
              onClick={run(() => {
                void clearAssetThumbnailsWithFeedback(csrfToken ?? "", asset.id).then((ok) => {
                  if (ok) {
                    onChanged();
                  }
                });
              })}
            >
              <Icon name="refresh" aria-hidden /> {t("assets.clear_thumbnails")}
            </button>
          )}
          <button type="button" className="document-more-item" onClick={run(() => setShareOpen(true))}>
            <Icon name="send" aria-hidden /> {t("assets.share_via_notification")}
          </button>
        </div>
      )}

      {shareOpen && <ShareAssetDialog asset={asset} onClose={() => setShareOpen(false)} />}
    </div>
  );
}
