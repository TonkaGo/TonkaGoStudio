// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { useT } from "../../i18n";
import { useEffect, useState } from "react";
import { listAssetChildren, type Asset } from "../../../api/assets";
import { useOpenTab } from "../../workspace/tabRoutes";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { formatSize, thumbnailURL } from "./AssetGridTab";

export function FolderView({ asset, videoPosterConfig }: { asset: Asset; videoPosterConfig: string | null }) {
  const t = useT();
  const openTab = useOpenTab();
  const [children, setChildren] = useState<Asset[]>([]);

  useEffect(() => {
    setChildren([]);
    void listAssetChildren(asset.id)
      .then(setChildren)
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [asset.id]);

  return (
    <div className="grid-tab asset-tab">
      <p className="hint">
        {asset.path} · {children.length} {t("assets.linked_objects")}
      </p>
      
      <table className="grid-table">
        <thead>
          <tr>
            <th />
            <th>{t("common.name")}</th>
            <th>{t("common.type")}</th>
            <th>{t("assets.size")}</th>
            <th>{t("common.modified")}</th>
          </tr>
        </thead>
        <tbody>
          {[...children]
            .sort((a, b) => {
              const af = a.type === "folder" ? 0 : 1;
              const bf = b.type === "folder" ? 0 : 1;
              if (af !== bf) return af - bf;
              return a.filename.localeCompare(b.filename);
            })
            .map((child) => (
            <tr key={child.id} onClick={() => openTab({ kind: "asset", title: child.path || child.filename, ref: child.id })}>
              <td className="grid-thumb">
                {child.type === "folder" ? (
                  <FolderPreview folderID={child.id} label={child.filename} videoPosterConfig={videoPosterConfig} />
                ) : child.type === "video" && videoPosterConfig ? (
                  <VideoAssetThumb assetID={child.id} configName={videoPosterConfig} label={child.filename} />
                ) : (
                  <AssetThumb src={thumbnailURL(child)} icon={child.type === "video" ? "movie" : child.type === "document" ? "description" : "image"} label={child.filename} />
                )}
              </td>
              <td>{child.filename}</td>
              <td>{child.type}</td>
              <td>{child.type === "folder" ? "" : formatSize(child.size_bytes)}</td>
              <td>{new Date(child.updated_at).toLocaleString()}</td>
            </tr>
          ))}
          {children.length === 0 && (
            <tr>
              <td colSpan={5} className="grid-empty">
                {t("assets.empty_folder_hint")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ImageEditStage shows the asset rotated (CSS) with a draggable
// crop rectangle drawn by mouse drag. The rectangle is reported
// in pixels of the ROTATED image, matching the server pipeline
// (rotate first, then crop). A full-image rectangle (crop 0)
// means "no crop".
