// Asset folder overview: the folder's direct children as preview tiles
// or the shared AssetGridTab with a folder scope.

import { useT } from "../../i18n";
import { useEffect, useState } from "react";
import { listAssetChildren, type Asset } from "../../../api/assets";
import { useOpenTab } from "../../workspace/tabRoutes";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { AssetThumb } from "../../ui/AssetThumb";
import { folderGridKey, useGridProfileStore } from "../../ui/gridProfile";
import { AssetGridTab } from "./AssetGridTab";
import { FolderOverview, type FolderOverviewItem } from "../../ui/FolderOverview";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { formatSize, thumbnailURL } from "./assetDisplay";
import { useAssetMenu } from "./useAssetMenu";

const ASSET_TYPE_KEYS: Record<string, string> = {
  folder: "folder.asset_type_folder",
  image: "folder.asset_type_image",
  video: "folder.asset_type_video",
  audio: "folder.asset_type_audio",
  document: "folder.asset_type_document",
};

export function FolderView({ asset, videoPosterConfig }: { asset: Asset; videoPosterConfig: string | null }) {
  const t = useT();
  const openTab = useOpenTab();
  const tiles = useGridProfileStore((state) => state.layouts[`${folderGridKey("asset", asset.id)}.view`]?.[0] === "tiles");
  const [children, setChildren] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const menu = useAssetMenu(() => setReloadTick((tick) => tick + 1));

  useEffect(() => {
    if (!tiles) return;
    let cancelled = false;
    setLoading(true);
    void listAssetChildren(asset.id)
      .then((rows) => {
        if (!cancelled) setChildren(rows);
      })
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [asset.id, reloadTick, tiles]);

  const items: FolderOverviewItem[] = children.map((child) => {
    const extension = child.filename.includes(".") ? child.filename.split(".").pop()?.toUpperCase() : "";
    const facts = child.type === "folder"
      ? ""
      : [extension, child.width && child.height ? `${child.width} × ${child.height}` : "", formatSize(child.size_bytes)].filter(Boolean).join(" · ");
    return {
      id: child.id,
      name: child.filename,
      sub: child.path,
      typeLabel: ASSET_TYPE_KEYS[child.type] ? t(ASSET_TYPE_KEYS[child.type]) : child.type,
      isFolder: child.type === "folder",
      preview: child.type === "folder" ? (
        <FolderPreview folderID={child.id} label={child.filename} videoPosterConfig={videoPosterConfig} />
      ) : child.type === "video" && videoPosterConfig ? (
        <VideoAssetThumb assetID={child.id} configName={videoPosterConfig} label={child.filename} />
      ) : (
        <AssetThumb src={thumbnailURL(child)} icon={child.type === "video" ? "movie" : child.type === "document" ? "description" : "image"} label={child.filename} />
      ),
      meta: facts || undefined,
      updatedAt: child.updated_at,
    };
  });

  return (
    <>
    <FolderOverview
      kind="asset"
      folderId={asset.id}
      renderList={(showTiles) => <AssetGridTab key={asset.id} folder={asset} poster={videoPosterConfig} onTiles={showTiles} />}
      name={asset.filename || "/"}
      path={asset.path}
      items={items}
      loading={loading}
      emptyText={t("assets.empty_folder_hint")}
      onOpen={(item) => openTab({ kind: "asset", title: item.sub || item.name, ref: item.id })}
      onItemContextMenu={(item, event) => {
        const child = children.find((candidate) => candidate.id === item.id);
        if (child) menu.open(child, event.clientX, event.clientY);
      }}
    />
    {menu.element}
    </>
  );
}
