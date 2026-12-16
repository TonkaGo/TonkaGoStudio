// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { useEffect, useRef, useState } from "react";
import { assetContentURL } from "../../../api/assets";
import { AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";

export function ImageEditStage({
  assetId,
  label,
  rotate,
  crop,
  onCrop,
}: {
  assetId: number;
  label: string;
  rotate: number;
  crop: { x: number; y: number; w: number; h: number };
  onCrop: (c: { x: number; y: number; w: number; h: number }) => void;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [assetId]);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number } | null>(null);

  const point = (event: React.MouseEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, rect: null as DOMRect | null };
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      rect,
    };
  };

  const startDrag = (event: React.MouseEvent) => {
    if (event.button !== 0) return;
    dragRef.current = { startX: event.clientX, startY: event.clientY };
  };

  const moveDrag = (event: React.MouseEvent) => {
    const drag = dragRef.current;
    const { x, y, rect } = point(event);
    if (!drag || !rect) return;
    const start = {
      x: drag.startX - rect.left,
      y: drag.startY - rect.top,
    };
    const left = Math.min(start.x, x);
    const top = Math.min(start.y, y);
    const width = Math.abs(x - start.x);
    const height = Math.abs(y - start.y);
    // Map displayed pixels to natural image pixels.
    const img = stageRef.current?.querySelector("img");
    const naturalW = img?.naturalWidth ?? 0;
    const naturalH = img?.naturalHeight ?? 0;
    if (!naturalW || !naturalH) return;
    const scaleX = naturalW / rect.width;
    const scaleY = naturalH / rect.height;
    onCrop({
      x: Math.round(left * scaleX),
      y: Math.round(top * scaleY),
      w: Math.round(width * scaleX),
      h: Math.round(height * scaleY),
    });
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  const quarterTurn = rotate % 180 !== 0;
  return (
    <div
      ref={stageRef}
      className="image-edit-stage"
      onMouseDown={startDrag}
      onMouseMove={moveDrag}
      onMouseUp={stopDrag}
      onMouseLeave={stopDrag}
    >
      {failed ? (
        <AssetErrorPlaceholder label={label} large />
      ) : (
        <>
          {!loaded && <AssetTypePlaceholder icon="image" label={label} large loading />}
          <img
            src={assetContentURL(assetId)}
            alt=""
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            style={{
              display: loaded ? undefined : "none",
              transform: `rotate(${rotate}deg)`,
              maxWidth: quarterTurn ? "none" : undefined,
            }}
          />
        </>
      )}
      {!failed && crop.w > 0 && crop.h > 0 && <ImageEditCropBox crop={crop} rotate={rotate} stageRef={stageRef} />}
    </div>
  );
}

// ImageEditCropBox positions the crop rectangle. It renders in
// stage coordinates by measuring the displayed image box.

export function ImageEditCropBox({
  crop,
  rotate,
  stageRef,
}: {
  crop: { x: number; y: number; w: number; h: number };
  rotate: number;
  stageRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const img = stageRef.current?.querySelector("img");
    const stage = stageRef.current;
    if (!img || !stage || !img.naturalWidth) {
      setBox(null);
      return;
    }
    const compute = () => {
      const rect = img.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const rotated = rotate % 180 !== 0;
      const dispW = rotated ? rect.height : rect.width;
      const dispH = rotated ? rect.width : rect.height;
      const scaleX = dispW / img.naturalWidth;
      const scaleY = dispH / img.naturalHeight;
      setBox({
        left: rect.left - stageRect.left + (rotated ? (rect.width - dispW) / 2 : 0) + crop.x * scaleX,
        top: rect.top - stageRect.top + (rotated ? (rect.height - dispH) / 2 : 0) + crop.y * scaleY,
        width: crop.w * scaleX,
        height: crop.h * scaleY,
      });
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(img);
    return () => observer.disconnect();
  }, [crop, rotate, stageRef]);
  if (!box) return null;
  return (
    <span
      className="image-edit-crop"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    />
  );
}

