// Geometry of image editable renditions, mirroring the server
// (service.ThumbnailFrame / imaging.FocusCropRect): which part of the
// original image (percent) a thumbnail config shows, given the editable
// crop and the asset focus point.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The fields of a thumbnail config that shape its geometry. */
export interface RenditionConfig {
  name: string;
  width: number;
  height: number;
  mode: string;
  transformations?: unknown[];
  pipeline_only?: boolean;
}

export const fullRect: Rect = { x: 0, y: 0, w: 100, h: 100 };

export function clampRect(rect: Rect): Rect {
  const w = Math.max(0, Math.min(100, rect.w));
  const h = Math.max(0, Math.min(100, rect.h));
  return {
    x: Math.max(0, Math.min(100 - w, rect.x)),
    y: Math.max(0, Math.min(100 - h, rect.y)),
    w,
    h,
  };
}

function focusCropSize(srcW: number, srcH: number, targetW: number, targetH: number): [number, number] {
  const srcRatio = srcW / srcH;
  const targetRatio = targetW / targetH;
  if (srcRatio > targetRatio) return [Math.max(1, Math.trunc(srcH * targetRatio)), srcH];
  return [srcW, Math.max(1, Math.trunc(srcW / targetRatio))];
}

function focusOffset(sourceSize: number, cropSize: number, focusPercent: number): number {
  if (cropSize >= sourceSize) return 0;
  const offset = Math.trunc((focusPercent / 100) * sourceSize - cropSize / 2);
  return Math.max(0, Math.min(sourceSize - cropSize, offset));
}

function remapFocus(focus: { x: number; y: number }, region: Rect): { x: number; y: number } {
  if (focus.x === 0 && focus.y === 0) return focus;
  const remap = (value: number, start: number, size: number) => Math.max(0.01, Math.min(100, ((value - start) / size) * 100));
  return { x: remap(focus.x, region.x, region.w), y: remap(focus.y, region.y, region.h) };
}

/**
 * The visible part of the original image (percent) for a rendition:
 * the crop region, narrowed by the focus crop of a fixed-size focus
 * config. Unknown geometry (pipelines, original file) keeps the region.
 */
export function renditionFrame(
  config: RenditionConfig | null,
  imageWidth: number,
  imageHeight: number,
  focus: { x: number; y: number },
  crop: Rect | null,
): Rect {
  const region = crop ?? fullRect;
  if (!config || config.transformations?.length || config.pipeline_only || config.width < 1 || config.height < 1
    || imageWidth < 1 || imageHeight < 1 || config.mode === "fit" || config.mode === "stretch") {
    return region;
  }
  if (config.mode !== "focus" && focus.x === 0 && focus.y === 0) return region;
  const regionW = Math.max(1, Math.round((region.w / 100) * imageWidth));
  const regionH = Math.max(1, Math.round((region.h / 100) * imageHeight));
  const localFocus = crop ? remapFocus(focus, region) : focus;
  const [w, h] = focusCropSize(regionW, regionH, config.width, config.height);
  const x = focusOffset(regionW, w, localFocus.x);
  const y = focusOffset(regionH, h, localFocus.y);
  return {
    x: region.x + (x / regionW) * region.w,
    y: region.y + (y / regionH) * region.h,
    w: (w / regionW) * region.w,
    h: (h / regionH) * region.h,
  };
}

/**
 * The largest crop with the given aspect ratio (width / height in
 * pixels), centred on the focus point (or the image centre). Without
 * an aspect the whole image.
 */
export function cropForAspect(aspect: number | null, imageWidth: number, imageHeight: number, focus: { x: number; y: number }): Rect {
  if (!aspect || imageWidth < 1 || imageHeight < 1) return fullRect;
  const percentAspect = (aspect * imageHeight) / imageWidth; // w% / h%
  let w = 100;
  let h = w / percentAspect;
  if (h > 100) {
    h = 100;
    w = h * percentAspect;
  }
  const centerX = focus.x === 0 && focus.y === 0 ? 50 : focus.x;
  const centerY = focus.x === 0 && focus.y === 0 ? 50 : focus.y;
  return clampRect({ x: centerX - w / 2, y: centerY - h / 2, w, h });
}
