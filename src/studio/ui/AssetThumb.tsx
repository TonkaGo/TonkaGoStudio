import { useEffect, useState } from "react";

import { Icon } from "./Icon";
import { AssetErrorPlaceholder } from "./AssetErrorPlaceholder";

// AssetTypePlaceholder is the neutral tile shown when an asset has
// no preview (yet): type icon + filename. With loading=true it
// pulses softly while the thumbnail/poster is still being produced
// (image generation on first request, video poster rendering in
// the background) — the preview area is never blank or broken.
export function AssetTypePlaceholder({
  icon,
  label,
  large = false,
  loading = false,
}: {
  icon: string;
  label: string;
  large?: boolean;
  loading?: boolean;
}) {
  return (
    <span
      className={`asset-thumb-placeholder${large ? " asset-thumb-placeholder-large" : ""}${loading ? " asset-thumb-placeholder-loading" : ""}`}
      title={label}
      aria-label={label}
    >
      <Icon name={icon} aria-hidden />
      <span className="asset-thumb-placeholder-name">{label}</span>
    </span>
  );
}

// AssetThumb shows an asset preview thumbnail in three states:
// - no thumbnail requested (src null): neutral placeholder,
// - thumbnail still loading/rendering: the same neutral placeholder
//   (pulsing) stays visible until the image actually arrives,
// - thumbnail fails to load (source missing/corrupt): the red
//   error placeholder instead of a broken image.
export function AssetThumb({
  src,
  icon,
  label,
}: {
  src: string | null;
  icon: string;
  label: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);
  if (!src) {
    return <AssetTypePlaceholder icon={icon} label={label} />;
  }
  if (failed) {
    return <AssetErrorPlaceholder label={label} />;
  }
  return (
    <>
      {!loaded && <AssetTypePlaceholder icon={icon} label={label} loading />}
      <img
        src={src}
        alt=""
        style={loaded ? undefined : { visibility: "hidden" }}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </>
  );
}
