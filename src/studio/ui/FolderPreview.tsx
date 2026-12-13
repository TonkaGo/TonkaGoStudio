import { useEffect, useState } from "react";

import { listAssetChildren, type Asset } from "../../api/assets";
import { thumbnailURL } from "../features/assets/AssetGridTab";
import { AssetThumb } from "./AssetThumb";
import { VideoAssetThumb } from "./VideoAssetThumb";

// FolderPreview shows the first previewable child of a folder
// (image thumbnail or video poster) as the folder's tile preview,
// like ReferenceCMS. It loads the children once (lazy on mount) and
// falls back to the plain folder placeholder when the folder has
// no image/video child or loading fails.
export function FolderPreview({
  folderID,
  label,
  videoPosterConfig,
}: {
  folderID: number;
  label: string;
  videoPosterConfig: string | null;
}) {
  const [child, setChild] = useState<Asset | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChild(null);
    setLoaded(false);
    void listAssetChildren(folderID)
      .then((children) => {
        if (cancelled) return;
        const preview =
          children.find((entry) => entry.type === "image") ??
          children.find((entry) => entry.type === "video");
        setChild(preview ?? null);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [folderID]);

  if (!loaded || !child) {
    return (
      <AssetThumb
        src={null}
        icon="folder"
        label={label}
      />
    );
  }
  if (child.type === "video" && videoPosterConfig) {
    return (
      <VideoAssetThumb
        assetID={child.id}
        configName={videoPosterConfig}
        label={child.filename}
      />
    );
  }
  return (
    <AssetThumb
      src={thumbnailURL(child)}
      icon={child.type === "video" ? "movie" : "image"}
      label={child.filename}
    />
  );
}
