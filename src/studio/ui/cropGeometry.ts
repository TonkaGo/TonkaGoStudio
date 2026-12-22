// Geometry of a crop rectangle in percent of the image, shared by the
// asset image editor, the image editable and the crop dialog for uploads.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export type CropHandle = "nw" | "ne" | "sw" | "se";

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

export function moveRect(rect: Rect, dx: number, dy: number): Rect {
  return clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy });
}

/**
 * The rectangle after dragging a corner to the point; the opposite corner
 * stays. percentAspect (width % / height %) keeps the proportions.
 */
export function resizeRect(origin: Rect, handle: CropHandle, point: Point, percentAspect: number | null, min = 0.5): Rect {
  const anchorX = handle.includes("w") ? origin.x + origin.w : origin.x;
  const anchorY = handle.includes("n") ? origin.y + origin.h : origin.y;
  let w = Math.max(min, Math.abs(point.x - anchorX));
  let h = Math.max(min, Math.abs(point.y - anchorY));
  if (percentAspect) {
    h = w / percentAspect;
    const maxH = handle.includes("n") ? anchorY : 100 - anchorY;
    if (h > maxH) { h = maxH; w = h * percentAspect; }
    const maxW = handle.includes("w") ? anchorX : 100 - anchorX;
    if (w > maxW) { w = maxW; h = w / percentAspect; }
  }
  return { x: handle.includes("w") ? anchorX - w : anchorX, y: handle.includes("n") ? anchorY - h : anchorY, w, h };
}

/** Scales the rectangle around its centre; size is 1..100 % of the largest crop. */
export function scaleRect(rect: Rect, largest: Rect, size: number): Rect {
  const w = (largest.w * size) / 100;
  const h = (largest.h * size) / 100;
  return clampRect({ x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h });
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
