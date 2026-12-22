// ImageCropDialog: cuts a chosen image file in the browser before it is
// uploaded. Works for every upload with a fixed format (profile picture,
// logo, teaser): the caller gives the size of the result and receives a
// small PNG, so large photos never leave the browser.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { useT } from "../i18n";
import { cropForAspect, moveRect, resizeRect, scaleRect, type CropHandle, type Point, type Rect } from "./cropGeometry";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { StudioButton } from "./StudioButton";

/** Files the browser may offer; everything else fails while decoding. */
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/gif,image/webp";

const HANDLES: CropHandle[] = ["nw", "ne", "sw", "se"];
const CENTER = { x: 0, y: 0 };
// Larger photos are reduced first; the canvas limit of mobile browsers.
const MAX_SIDE = 2048;
const MIN_SIZE = 10;

type Drag = { start: Point; origin: Rect; handle?: CropHandle };

function drawn(source: CanvasImageSource, width: number, height: number, turned = false): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = turned ? height : width;
  canvas.height = turned ? width : height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  if (turned) {
    context.translate(height, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function readImage(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    return drawn(bitmap, Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  } finally {
    bitmap.close();
  }
}

interface ImageCropDialogProps {
  file: Blob;
  title: string;
  /** Size of the result in pixels; also sets the proportions of the crop. */
  width: number;
  height: number;
  /** Shows the crop as a circle (profile pictures). */
  round?: boolean;
  applyLabel?: string;
  /** Receives the cut PNG. The dialog stays open while the promise runs. */
  onApply: (image: Blob) => Promise<void> | void;
  onClose: () => void;
}

export function ImageCropDialog({ file, title, width, height, round = false, applyLabel, onApply, onClose }: ImageCropDialogProps) {
  const t = useT();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const largest = image ? cropForAspect(width / height, image.width, image.height, CENTER) : null;
  const size = largest && crop ? Math.round((crop.w / largest.w) * 100) : 100;

  const show = (next: HTMLCanvasElement) => {
    setImage(next);
    setCrop(cropForAspect(width / height, next.width, next.height, CENTER));
  };

  useEffect(() => {
    let active = true;
    setFailed(false);
    readImage(file)
      .then((next) => { if (active) show(next); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
  }, [image]);

  const pointOf = (event: PointerEvent): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return { x: 0, y: 0 };
    const percent = (value: number) => Math.max(0, Math.min(100, value * 100));
    return { x: percent((event.clientX - rect.left) / rect.width), y: percent((event.clientY - rect.top) / rect.height) };
  };
  const start = (event: PointerEvent, handle?: CropHandle) => {
    if (event.button !== 0 || !crop || busy) return;
    event.preventDefault();
    event.stopPropagation();
    stageRef.current?.focus({ preventScroll: true });
    stageRef.current?.setPointerCapture(event.pointerId);
    setDrag({ start: pointOf(event), origin: crop, handle });
  };
  const move = (event: PointerEvent) => {
    if (!drag || !largest) return;
    const point = pointOf(event);
    setCrop(drag.handle
      ? resizeRect(drag.origin, drag.handle, point, largest.w / largest.h, (largest.w * MIN_SIZE) / 100)
      : moveRect(drag.origin, point.x - drag.start.x, point.y - drag.start.y));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!crop) return;
    const step = event.shiftKey ? 5 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    setCrop(moveRect(crop, delta[0], delta[1]));
  };

  const apply = async () => {
    if (!image || !crop || busy) return;
    setBusy(true);
    try {
      const result = document.createElement("canvas");
      result.width = width;
      result.height = height;
      const context = result.getContext("2d");
      if (!context) throw new Error("no canvas");
      context.imageSmoothingQuality = "high";
      context.drawImage(image, (crop.x / 100) * image.width, (crop.y / 100) * image.height,
        (crop.w / 100) * image.width, (crop.h / 100) * image.height, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) => result.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no image");
      await onApply(blob);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      icon="crop"
      size="md"
      onClose={onClose}
      closeDisabled={busy}
      dismissOnBackdrop={false}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <StudioButton variant="primary" icon="check" busy={busy} busyLabel={t("common.save_busy")} disabled={!image || !crop} onClick={() => void apply()}>
            {applyLabel ?? t("common.apply")}
          </StudioButton>
        </>
      }
    >
      {failed ? <p className="image-crop-error" role="alert"><Icon name="broken_image" aria-hidden /> {t("imagecrop.unreadable")}</p> : (
        <div className="image-crop">
          <div className="image-feature-canvas">
            {!image ? <p className="hint">{t("common.loading")}</p> : (
              <div ref={stageRef} className="image-feature-stage" tabIndex={0} role="group" aria-label={t("imagecrop.hint")}
                onPointerDown={(event) => start(event)} onPointerMove={move} onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)} onKeyDown={onKeyDown}>
                <canvas ref={canvasRef} />
                {crop && (
                  <div className={`image-feature-window is-crop${round ? " is-round" : ""}`} style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.w}%`, height: `${crop.h}%` }}>
                    {HANDLES.map((handle) => <span key={handle} className={`image-feature-handle is-${handle}`} onPointerDown={(event) => start(event, handle)} />)}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="image-crop-tools">
            <label>
              <span>{t("imagecrop.size")}</span>
              <input type="range" min={MIN_SIZE} max={100} value={size} disabled={!crop || busy}
                onChange={(event) => { if (crop && largest) setCrop(scaleRect(crop, largest, Number(event.target.value))); }} />
            </label>
            <StudioButton icon="rotate_right" className="icon-button" disabled={!image || busy} title={t("assets.rotate_right")} aria-label={t("assets.rotate_right")}
              onClick={() => { if (image) show(drawn(image, image.width, image.height, true)); }} />
          </div>
          <p className="hint">{t("imagecrop.hint")}</p>
        </div>
      )}
    </Modal>
  );
}
