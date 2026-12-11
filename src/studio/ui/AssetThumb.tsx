import { useState } from "react";

import { Icon } from "./Icon";

// AssetThumb shows an asset preview thumbnail; when the thumbnail
// cannot be produced (too large, corrupt, unsupported format) it
// falls back to a labelled placeholder (icon + filename) instead of
// a broken image. The icon comes from the asset's type.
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
  if (!src || failed) {
    return (
      <span className="asset-thumb-placeholder" title={label} aria-label={label}>
        <Icon name={icon} aria-hidden />
        <span className="asset-thumb-placeholder-name">{label}</span>
      </span>
    );
  }
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}
