import { Icon } from "./Icon";

// AssetErrorPlaceholder is shown when an asset preview cannot be
// loaded at all (source file missing or corrupt — e.g. after a
// storage loss). Unlike the neutral type-icon placeholder for
// assets without a thumbnail, the error icon plus danger styling
// makes the failure obvious instead of looking like a broken <img>.
// "error" is part of the bundled icon subset (StudioLayout uses it).
export function AssetErrorPlaceholder({
  label,
  large = false,
}: {
  label: string;
  large?: boolean;
}) {
  return (
    <span
      className={`asset-thumb-placeholder asset-thumb-placeholder-error${large ? " asset-thumb-placeholder-large" : ""}`}
      title={label}
      aria-label={label}
      role="img"
    >
      <Icon name="error" aria-hidden />
      <span className="asset-thumb-placeholder-name">{label}</span>
    </span>
  );
}
