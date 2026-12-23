import { t } from "../../i18n";
export interface ImageCrop {
  cropLeft: number;
  cropTop: number;
  cropWidth: number;
  cropHeight: number;
  cropPercent: true;
}

export interface ImageOverlay {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  name: string;
  title: string;
  url: string;
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(t("image.invalid_overlay_data", { label: label }));
  }
  return value as Record<string, unknown>;
}

function percentage(value: unknown, label: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    throw new Error(t("image.out_of_range", { label }));
  }
  return parsed;
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Error(t("image.invalid_text", { label: label }));
  return value;
}

function validateOverlayURL(value: string, label: string): string {
  const url = value.trim();
  if (!url) return value;
  if (/[\\\u0000-\u001f\u007f]/.test(url) || url.startsWith("//")) {
    throw new Error(t("image.invalid_link_target", { label: label }));
  }
  let parsed: URL;
  try {
    parsed = new URL(url, "https://tonkago.invalid");
  } catch {
    throw new Error(t("image.invalid_link_target", { label: label }));
  }
  if (!["https:", "http:", "mailto:", "tel:"].includes(parsed.protocol)) {
    throw new Error(t("image.unsafe_link_target", { label: label }));
  }
  return value;
}

export function readImageCrop(value: unknown): ImageCrop | null {
  if (value === undefined || value === null || value === "") return null;
  const source = record(value, t("image.mode_crop"));
  const cropLeft = percentage(source.cropLeft, t("image.crop_x"));
  const cropTop = percentage(source.cropTop, t("image.crop_y"));
  const cropWidth = percentage(source.cropWidth, t("image.crop_width"));
  const cropHeight = percentage(source.cropHeight, t("image.crop_height"));
  if (cropWidth <= 0 || cropHeight <= 0 || cropLeft + cropWidth > 100 || cropTop + cropHeight > 100) {
    throw new Error(t("image.crop_outside"));
  }
  return { cropLeft, cropTop, cropWidth, cropHeight, cropPercent: true };
}

export function readImageOverlays(value: unknown, label: string): ImageOverlay[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(t("image.invalid_overlay_data", { label: label }));
  return value.map((item, index) => {
    const source = record(item, `${label} ${index + 1}`);
    const width = percentage(source.width ?? 0, t("image.overlay_width", { label: label, index: index + 1 }));
    const height = percentage(source.height ?? 0, t("image.overlay_height", { label: label, index: index + 1 }));
    const left = percentage(source.left, `${label} ${index + 1} X`);
    const top = percentage(source.top, `${label} ${index + 1} Y`);
    if (left + width > 100 || top + height > 100) {
      throw new Error(t("image.overlay_outside", { label: label, index: index + 1 }));
    }
    const url = validateOverlayURL(text(source.url, `${label} ${index + 1} Link`), `${label} ${index + 1}`);
    return {
      id: text(source.id, `${label} ${index + 1} ID`) || `overlay-${index}`,
      left,
      top,
      width,
      height,
      name: text(source.name, t("image.overlay_name", { label: label, index: index + 1 })),
      title: text(source.title, t("image.overlay_title", { label: label, index: index + 1 })),
      url,
    };
  });
}

export function imageOverlayData(hotspots: ImageOverlay[], markers: ImageOverlay[]) {
  return {
    hotspots: hotspots.map(({ id, left, top, width, height, name, title, url }) => ({
      id, left, top, width, height, name, title,
      url: validateOverlayURL(url, "Hotspot"),
    })),
    marker: markers.map(({ id, left, top, name, title, url }) => ({
      id, left, top, name, title,
      url: validateOverlayURL(url, "Marker"),
    })),
  };
}
