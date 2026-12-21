import type { Asset } from "../../../api/assets";

// thumbnailURL serves the small thumbnail of an image asset via the
// admin API (requires authentication, no public reference check).
// Videos have no image thumbnail; their poster frame comes from the
// video rendition pipeline (see VideoAssetThumb).
export function thumbnailURL(asset: Asset): string | null {
  if (asset.type !== "image") {
    return null;
  }
  return `/admin/api/v1/assets/${asset.id}/thumb/thumb`;
}

// videoPosterURL serves the poster frame of a video asset under a
// named video thumbnail config. The first request triggers the
// background rendering (404 until the rendition is done).
export function videoPosterURL(asset: Asset, configName: string): string {
  return `/admin/api/v1/assets/${asset.id}/video-poster/${configName}`;
}

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"];

// Always the largest fitting unit (binary steps), two decimals from KB up:
// 1.50 GB, 2.00 TB — so sizes keep one notation.
export function formatSize(bytes: number): string {
  let value = Math.max(0, bytes || 0);
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // 1023.999 KB rounds to 1024.00: step up instead.
  if (unit > 0 && unit < SIZE_UNITS.length - 1 && Number(value.toFixed(2)) >= 1024) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(2)} ${SIZE_UNITS[unit]}`;
}
