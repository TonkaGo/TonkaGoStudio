// AssetMoreMenu: the footer "Mehr" popover of the asset editor —
// a flat FooterMoreMenu (the shared component also used by the
// class editor). Items mirror the editor asset menu: rename,
// delete, upload new version, download, clear preview images,
// share via notification.
import { useT } from "../../i18n";
import { useState } from "react";

import { assetContentURL, type Asset } from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { FooterMoreMenu, type FooterMoreMenuItem } from "../../ui/FooterMoreMenu";
import { ShareLinksDialog } from "../../ui/ShareLinksDialog";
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
  const [shareOpen, setShareOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);

  const items: FooterMoreMenuItem[] = [
    { label: t("common.rename"), icon: "edit", onClick: onRename },
    { label: t("common.delete"), icon: "delete", onClick: onDelete },
    ...(asset.type !== "folder"
      ? [
          {
            label: t("assets.upload_new_version"),
            icon: "upload",
            onClick: () => {
              void pickAndReplaceAsset(asset).then((ok) => {
                if (ok) {
                  onChanged();
                }
              });
            },
          },
          {
            label: t("assets.download"),
            icon: "download",
            onClick: () => window.open(`${assetContentURL(asset.id)}?download=1`, "_blank", "noopener"),
          },
        ]
      : []),
    ...(asset.type === "image" || asset.type === "video"
      ? [
          {
            label: t("assets.clear_thumbnails"),
            icon: "refresh",
            onClick: () => {
              void clearAssetThumbnailsWithFeedback(csrfToken ?? "", asset.id).then((ok) => {
                if (ok) {
                  onChanged();
                }
              });
            },
          },
        ]
      : []),
    ...(asset.type !== "folder" ? [{ label: t("share.menu"), icon: "link", onClick: () => setLinksOpen(true) }] : []),
    { label: t("assets.share_via_notification"), icon: "send", onClick: () => setShareOpen(true) },
  ];

  return (
    <>
      <FooterMoreMenu label={t("documents.more")} items={items} />
      {linksOpen && <ShareLinksDialog kind="asset" id={asset.id} path={asset.path} onClose={() => setLinksOpen(false)} />}
      {shareOpen && <ShareAssetDialog asset={asset} onClose={() => setShareOpen(false)} />}
    </>
  );
}
