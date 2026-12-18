// Asset image editor: rotate, mirror, crop (free or a fixed aspect
// ratio, with handles) and resize. The preview is drawn on a canvas in
// the edited orientation, so the crop addresses exactly the pixels the
// server cuts (it applies rotation and mirroring before the crop). The
// result is stored as a new asset version; the original stays in the
// version history. Bundles add image tools (Integration.ImageTools, e.g.
// AI editing): a toolbar button opens a prompt bar above the canvas,
// the area is marked with a brush on the image itself and the preview
// replaces the canvas until it is applied (new version) or discarded.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useT } from "../../i18n";
import { assetContentURL } from "../../../api/assets";
import { Icon } from "../../ui/Icon";
import { AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { clampRect, type Rect } from "../documents/imageEditableGeometry";
import { useSdkStore, type ModuleImageToolPreset } from "../../sdk/sdkStore";
import { useAuthStore } from "../../auth/authStore";
import { ImageAiBar } from "./ImageAiBar";
import { uiAlert } from "../../ui/dialogs";

function loadPreview(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("preview"));
    element.src = url;
  });
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export interface ImageEditOperation {
  rotate: number;
  flip_h: boolean;
  flip_v: boolean;
  crop_x: number;
  crop_y: number;
  crop_w: number;
  crop_h: number;
  width: number;
  height: number;
}

type Point = { x: number; y: number };
type Handle = "nw" | "ne" | "sw" | "se";
type Drag =
  | { type: "draw"; start: Point; current: Point }
  | { type: "move"; start: Point; origin: Rect }
  | { type: "resize"; handle: Handle; origin: Rect };

const HANDLES: Handle[] = ["nw", "ne", "sw", "se"];
const PREVIEW_MAX = 1600;
const ASPECTS: { key: string; label: string; value: number | "original" | null }[] = [
  { key: "free", label: "", value: null },
  { key: "original", label: "", value: "original" },
  { key: "1:1", label: "1:1", value: 1 },
  { key: "4:3", label: "4:3", value: 4 / 3 },
  { key: "3:2", label: "3:2", value: 3 / 2 },
  { key: "16:9", label: "16:9", value: 16 / 9 },
  { key: "3:4", label: "3:4", value: 3 / 4 },
  { key: "9:16", label: "9:16", value: 9 / 16 },
];

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

// Rotates a percent rectangle a quarter turn clockwise (or back).
function rotateRect(rect: Rect, clockwise: boolean): Rect {
  return clockwise
    ? { x: 100 - rect.y - rect.h, y: rect.x, w: rect.h, h: rect.w }
    : { x: rect.y, y: 100 - rect.x - rect.w, w: rect.h, h: rect.w };
}

interface Props {
  assetId: number;
  label: string;
  /** File checksum: busts the browser cache after an edit. */
  version?: string;
  busy: boolean;
  /** Current edit (null = nothing changed), reported on every change. */
  onChange: (operation: ImageEditOperation | null) => void;
  onSave: () => void;
  /** An image tool stored a new version (reload the asset). */
  onReplaced?: (message: string) => void;
}

export function ImageEditor({ assetId, label, version = "", busy, onChange, onSave, onReplaced }: Props) {
  const t = useT();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [aspectKey, setAspectKey] = useState("free");
  const [targetWidth, setTargetWidth] = useState(0);
  const [targetHeight, setTargetHeight] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // --- bundle image tools (AI editing) ---
  const allTools = useSdkStore((state) => state.imageTools);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const tools = allTools.filter((tool) => !tool.permission || hasPermission(tool.permission));
  const [toolKey, setToolKey] = useState<string | null>(null);
  const tool = tools.find((entry) => entry.key === toolKey) ?? null;
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [aiPreview, setAiPreview] = useState<{ token: string; image: HTMLImageElement } | null>(null);
  const [aiCompare, setAiCompare] = useState(false);
  const [brush, setBrush] = useState(36);
  const [eraser, setEraser] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [painting, setPainting] = useState(false);
  const maskRef = useRef<HTMLCanvasElement>(null);
  const lastPaint = useRef<Point | null>(null);
  const previewToken = useRef<string>("");
  previewToken.current = aiPreview?.token ?? "";

  useEffect(() => {
    setFailed(false);
    setImage(null);
    const element = new Image();
    element.onload = () => setImage(element);
    element.onerror = () => setFailed(true);
    element.src = `${assetContentURL(assetId)}?v=${encodeURIComponent(version)}`;
    return () => { element.onload = null; element.onerror = null; };
  }, [assetId, version]);

  const naturalWidth = image?.naturalWidth ?? 0;
  const naturalHeight = image?.naturalHeight ?? 0;
  const quarter = rotate % 180 !== 0;
  const editedWidth = quarter ? naturalHeight : naturalWidth;
  const editedHeight = quarter ? naturalWidth : naturalHeight;

  // Preview in the edited orientation (scaled down for large files). An
  // image-tool preview replaces the picture (tools need an unrotated,
  // unchanged image, so rotation and mirroring are off then).
  const shown = aiPreview && !aiCompare ? aiPreview.image : image;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !shown || !editedWidth) return;
    const sourceWidth = shown === image ? naturalWidth : shown.naturalWidth;
    const sourceHeight = shown === image ? naturalHeight : shown.naturalHeight;
    const outWidth = shown === image ? editedWidth : sourceWidth;
    const outHeight = shown === image ? editedHeight : sourceHeight;
    const scale = Math.min(1, PREVIEW_MAX / Math.max(outWidth, outHeight));
    const width = Math.max(1, Math.round(outWidth * scale));
    const height = Math.max(1, Math.round(outHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const mask = maskRef.current;
    if (mask && (mask.width !== width || mask.height !== height)) {
      mask.width = width;
      mask.height = height;
      setHasMask(false);
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(width / 2, height / 2);
    if (shown === image) {
      context.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      context.rotate((rotate * Math.PI) / 180);
    }
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    context.drawImage(shown, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    context.restore();
  }, [shown, image, rotate, flipH, flipV, editedWidth, editedHeight, naturalWidth, naturalHeight, toolKey]);

  const aspect = useMemo(() => {
    const preset = ASPECTS.find((item) => item.key === aspectKey)?.value ?? null;
    if (preset === "original") return naturalWidth && naturalHeight ? editedWidth / editedHeight : null;
    return preset;
  }, [aspectKey, editedWidth, editedHeight, naturalWidth, naturalHeight]);
  const percentAspect = aspect && editedWidth ? (aspect * editedHeight) / editedWidth : null; // w% / h%

  const cropPixels = crop && editedWidth
    ? {
        x: Math.round((crop.x / 100) * editedWidth),
        y: Math.round((crop.y / 100) * editedHeight),
        w: Math.max(1, Math.round((crop.w / 100) * editedWidth)),
        h: Math.max(1, Math.round((crop.h / 100) * editedHeight)),
      }
    : null;
  const cutWidth = cropPixels?.w ?? editedWidth;
  const cutHeight = cropPixels?.h ?? editedHeight;
  const resultWidth = targetWidth > 0 ? targetWidth : targetHeight > 0 ? Math.round((targetHeight * cutWidth) / Math.max(1, cutHeight)) : cutWidth;
  const resultHeight = targetHeight > 0 ? targetHeight : targetWidth > 0 ? Math.round((targetWidth * cutHeight) / Math.max(1, cutWidth)) : cutHeight;
  const scaled = targetWidth > 0 || targetHeight > 0;
  const changed = rotate !== 0 || flipH || flipV || crop !== null || scaled;

  useEffect(() => {
    if (!changed || !editedWidth) {
      onChange(null);
      return;
    }
    onChange({
      rotate, flip_h: flipH, flip_v: flipV,
      crop_x: cropPixels?.x ?? 0, crop_y: cropPixels?.y ?? 0,
      crop_w: cropPixels ? Math.min(cropPixels.w, editedWidth - cropPixels.x) : 0,
      crop_h: cropPixels ? Math.min(cropPixels.h, editedHeight - cropPixels.y) : 0,
      width: scaled ? resultWidth : 0,
      height: scaled ? resultHeight : 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed, rotate, flipH, flipV, crop, targetWidth, targetHeight, editedWidth, editedHeight]);

  const largestCrop = (ratio: number | null): Rect => {
    if (!ratio) return { x: 0, y: 0, w: 100, h: 100 };
    let w = 100;
    let h = w / ratio;
    if (h > 100) {
      h = 100;
      w = h * ratio;
    }
    return { x: (100 - w) / 2, y: (100 - h) / 2, w, h };
  };

  const chooseAspect = (key: string) => {
    setAspectKey(key);
    const preset = ASPECTS.find((item) => item.key === key)?.value ?? null;
    if (preset === null || !editedWidth) return;
    const value = preset === "original" ? editedWidth / editedHeight : preset;
    setCrop(clampRect(largestCrop((value * editedHeight) / editedWidth)));
  };

  const turn = (clockwise: boolean) => {
    setRotate((current) => (current + (clockwise ? 90 : 270)) % 360);
    setCrop((current) => (current ? rotateRect(current, clockwise) : current));
    setTargetWidth(0);
    setTargetHeight(0);
    if (aspectKey !== "free" && aspectKey !== "original") {
      const [a, b] = aspectKey.split(":");
      if (a && b && a !== b) setAspectKey(`${b}:${a}`);
    }
  };
  const mirror = (horizontal: boolean) => {
    if (horizontal) setFlipH((value) => !value);
    else setFlipV((value) => !value);
    setCrop((current) => current && (horizontal
      ? { ...current, x: 100 - current.x - current.w }
      : { ...current, y: 100 - current.y - current.h }));
  };
  const reset = () => {
    setRotate(0);
    setFlipH(false);
    setFlipV(false);
    setCrop(null);
    setAspectKey("free");
    setTargetWidth(0);
    setTargetHeight(0);
  };

  // --- image tools ---
  const clearMask = () => {
    const mask = maskRef.current;
    mask?.getContext("2d")?.clearRect(0, 0, mask.width, mask.height);
    setHasMask(false);
  };
  const dropPreview = () => {
    const token = previewToken.current;
    if (tool && token) void tool.send({ action: "discard", asset_id: assetId, token }).catch(() => undefined);
    setAiPreview(null);
    setAiCompare(false);
  };
  const openTool = (key: string) => {
    if (toolKey === key) {
      dropPreview();
      clearMask();
      setToolKey(null);
      setAiMessage(null);
      return;
    }
    setCrop(null);
    setAiMessage(null);
    setToolKey(key);
  };
  // Leaving the editor drops an unapplied preview on the server.
  useEffect(() => () => {
    const token = previewToken.current;
    const active = useSdkStore.getState().imageTools.find((entry) => entry.key === toolKey);
    if (active && token) void active.send({ action: "discard", asset_id: assetId, token }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const generate = async (preset?: ModuleImageToolPreset) => {
    if (!tool || aiBusy) return;
    const prompt = aiPrompt.trim();
    if (!preset && !prompt) {
      setAiMessage({ text: t("assets.ai_prompt_required"), error: true });
      return;
    }
    if (preset?.needsMask && !hasMask) {
      setAiMessage({ text: t("assets.ai_mask_required"), error: true });
      return;
    }
    setAiBusy(true);
    setAiMessage(null);
    try {
      const mask = hasMask && maskRef.current ? maskRef.current.toDataURL("image/png") : undefined;
      // A follow-up prompt continues from the shown preview.
      const base = previewToken.current || undefined;
      const response = await tool.send({ action: "generate", asset_id: assetId, prompt, preset: preset?.key, mask, token: base });
      if (!response.token || !response.preview_url) {
        throw new Error(response.message || t("assets.ai_no_result"));
      }
      const preview = await loadPreview(response.preview_url);
      if (base && base !== response.token) void tool.send({ action: "discard", asset_id: assetId, token: base }).catch(() => undefined);
      setAiPreview({ token: response.token, image: preview });
      setAiCompare(false);
      clearMask();
      setAiMessage(response.message ? { text: response.message, error: false } : null);
    } catch (err) {
      // Server/provider errors (e.g. no image provider configured) get
      // the studio dialog; only input hints stay inline in the bar.
      void uiAlert(errorText(err), { title: tool.label || t("common.error") });
    } finally {
      setAiBusy(false);
    }
  };
  const applyPreview = async () => {
    if (!tool || !aiPreview) return;
    setAiBusy(true);
    try {
      const response = await tool.send({ action: "apply", asset_id: assetId, token: aiPreview.token });
      setAiPreview(null);
      setToolKey(null);
      onReplaced?.(response.message || t("assets.ai_applied"));
    } catch (err) {
      void uiAlert(errorText(err), { title: tool.label || t("common.error") });
    } finally {
      setAiBusy(false);
    }
  };
  const discardPreview = () => {
    dropPreview();
    setAiMessage(null);
  };
  const canvasPoint = (event: { clientX: number; clientY: number }): Point => {
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect();
    if (!canvas || !rect || !rect.width || !rect.height) return { x: 0, y: 0 };
    return { x: ((event.clientX - rect.left) / rect.width) * canvas.width, y: ((event.clientY - rect.top) / rect.height) * canvas.height };
  };
  const paint = (from: Point, to: Point) => {
    const mask = maskRef.current;
    const canvas = canvasRef.current;
    const context = mask?.getContext("2d");
    if (!mask || !canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    const scale = rect.width ? canvas.width / rect.width : 1;
    context.save();
    context.globalCompositeOperation = eraser ? "destination-out" : "source-over";
    context.strokeStyle = "#e11d48";
    context.fillStyle = "#e11d48";
    context.lineWidth = brush * scale;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
    context.restore();
    if (!eraser) setHasMask(true);
  };

  // --- crop interaction (percent of the edited image) ---
  const stagePoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
    return { x: clamp(((event.clientX - rect.left) / rect.width) * 100), y: clamp(((event.clientY - rect.top) / rect.height) * 100) };
  };
  const resized = (origin: Rect, handle: Handle, point: Point): Rect => {
    const anchorX = handle.includes("w") ? origin.x + origin.w : origin.x;
    const anchorY = handle.includes("n") ? origin.y + origin.h : origin.y;
    let w = Math.max(0.5, Math.abs(point.x - anchorX));
    let h = Math.max(0.5, Math.abs(point.y - anchorY));
    if (percentAspect) {
      h = w / percentAspect;
      const maxH = handle.includes("n") ? anchorY : 100 - anchorY;
      if (h > maxH) { h = maxH; w = h * percentAspect; }
      const maxW = handle.includes("w") ? anchorX : 100 - anchorX;
      if (w > maxW) { w = maxW; h = w / percentAspect; }
    }
    return { x: handle.includes("w") ? anchorX - w : anchorX, y: handle.includes("n") ? anchorY - h : anchorY, w, h };
  };
  const drawn = (start: Point, current: Point): Rect => {
    const handle = `${current.y < start.y ? "n" : "s"}${current.x < start.x ? "w" : "e"}` as Handle;
    return resized({ x: start.x, y: start.y, w: 0, h: 0 }, handle, current);
  };
  const capture = (event: ReactPointerEvent<HTMLElement>) => {
    try {
      stageRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Capture only keeps the drag alive outside the stage.
    }
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !image) return;
    event.preventDefault();
    stageRef.current?.focus({ preventScroll: true });
    capture(event);
    if (tool) {
      if (aiBusy || aiCompare) return;
      const point = canvasPoint(event);
      lastPaint.current = point;
      setPainting(true);
      paint(point, point);
      return;
    }
    const point = stagePoint(event);
    if (crop && point.x >= crop.x && point.x <= crop.x + crop.w && point.y >= crop.y && point.y <= crop.y + crop.h) {
      setDrag({ type: "move", start: point, origin: crop });
    } else {
      setDrag({ type: "draw", start: point, current: point });
    }
  };
  const onHandleDown = (event: ReactPointerEvent<HTMLElement>, handle: Handle) => {
    if (event.button !== 0 || !crop) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    setDrag({ type: "resize", handle, origin: crop });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool) {
      if (!painting || !lastPaint.current) return;
      const point = canvasPoint(event);
      paint(lastPaint.current, point);
      lastPaint.current = point;
      return;
    }
    if (!drag) return;
    const point = stagePoint(event);
    if (drag.type === "draw") setDrag({ ...drag, current: point });
    else if (drag.type === "move") {
      setCrop({
        ...drag.origin,
        x: clamp(drag.origin.x + point.x - drag.start.x, 0, 100 - drag.origin.w),
        y: clamp(drag.origin.y + point.y - drag.start.y, 0, 100 - drag.origin.h),
      });
    } else setCrop(clampRect(resized(drag.origin, drag.handle, point)));
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (tool) {
      setPainting(false);
      lastPaint.current = null;
      return;
    }
    if (drag?.type === "draw") {
      const rect = drawn(drag.start, stagePoint(event));
      if (rect.w >= 1 && rect.h >= 1) setCrop(clampRect(rect));
    }
    setDrag(null);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (tool) {
      if (event.key === "Escape" || event.key === "Delete") {
        event.preventDefault();
        clearMask();
      }
      return;
    }
    if (!crop) return;
    const step = event.shiftKey ? 5 : 0.5;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (event.key === "Escape" || event.key === "Delete") {
      event.preventDefault();
      setCrop(null);
      return;
    }
    if (!delta) return;
    event.preventDefault();
    setCrop({ ...crop, x: clamp(crop.x + delta[0], 0, 100 - crop.w), y: clamp(crop.y + delta[1], 0, 100 - crop.h) });
  };

  // Numeric crop fields (pixels of the edited image).
  const setCropPixels = (field: "x" | "y" | "w" | "h", value: number) => {
    if (!editedWidth) return;
    const base = cropPixels ?? { x: 0, y: 0, w: editedWidth, h: editedHeight };
    const next = { ...base, [field]: Math.max(0, Math.round(value) || 0) };
    if (percentAspect && aspect && (field === "w" || field === "h")) {
      if (field === "w") next.h = Math.round(next.w / aspect);
      else next.w = Math.round(next.h * aspect);
    }
    next.w = clamp(next.w, 1, editedWidth);
    next.h = clamp(next.h, 1, editedHeight);
    next.x = clamp(next.x, 0, editedWidth - next.w);
    next.y = clamp(next.y, 0, editedHeight - next.h);
    setCrop({ x: (next.x / editedWidth) * 100, y: (next.y / editedHeight) * 100, w: (next.w / editedWidth) * 100, h: (next.h / editedHeight) * 100 });
  };
  const setResultWidth = (value: number) => {
    const width = Math.max(0, Math.round(value) || 0);
    setTargetWidth(width);
    setTargetHeight(width > 0 ? Math.max(1, Math.round((width * cutHeight) / Math.max(1, cutWidth))) : 0);
  };
  const setResultHeight = (value: number) => {
    const height = Math.max(0, Math.round(value) || 0);
    setTargetHeight(height);
    setTargetWidth(height > 0 ? Math.max(1, Math.round((height * cutWidth) / Math.max(1, cutHeight))) : 0);
  };
  // A new crop changes the proportions: keep the chosen width.
  useEffect(() => {
    if (targetWidth > 0) setTargetHeight(Math.max(1, Math.round((targetWidth * cutHeight) / Math.max(1, cutWidth))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutWidth, cutHeight]);

  const shownCrop = drag?.type === "draw" ? drawn(drag.start, drag.current) : crop;
  const upscale = resultWidth > cutWidth;

  return (
    <div className="image-editor-layout">
      <div className="image-editor-main">
        <div className="image-editor-toolbar" role="toolbar" aria-label={t("assets.edit_tools")}>
          <button type="button" disabled={!!tool} onClick={() => turn(false)} title={t("assets.rotate_left")} aria-label={t("assets.rotate_left")}><Icon name="rotate_left" aria-hidden /></button>
          <button type="button" disabled={!!tool} onClick={() => turn(true)} title={t("assets.rotate_right")} aria-label={t("assets.rotate_right")}><Icon name="rotate_right" aria-hidden /></button>
          <span className="image-editor-sep" aria-hidden="true" />
          <button type="button" disabled={!!tool} aria-pressed={flipH} onClick={() => mirror(true)} title={t("assets.flip_horizontal")} aria-label={t("assets.flip_horizontal")}><Icon name="flip" aria-hidden /></button>
          <button type="button" disabled={!!tool} aria-pressed={flipV} onClick={() => mirror(false)} title={t("assets.flip_vertical")} aria-label={t("assets.flip_vertical")}><Icon name="flip" className="is-vertical" aria-hidden /></button>
          {tools.length > 0 && <span className="image-editor-sep" aria-hidden="true" />}
          {tools.map((entry) => (
            <button key={entry.key} type="button" aria-pressed={toolKey === entry.key}
              disabled={!image || aiBusy || (changed && toolKey !== entry.key)}
              title={changed && toolKey !== entry.key ? t("assets.ai_pending_changes") : entry.description || entry.label}
              onClick={() => openTool(entry.key)}>
              <Icon name={entry.icon || "auto_awesome"} aria-hidden /> {entry.label}
            </button>
          ))}
          <span className="image-editor-sep" aria-hidden="true" />
          <button type="button" disabled={!changed || !!tool} onClick={reset} title={t("assets.edit_reset")}><Icon name="restart_alt" aria-hidden /> {t("assets.edit_reset")}</button>
        </div>
        {tool && (
          <ImageAiBar
            tool={tool}
            prompt={aiPrompt}
            onPrompt={setAiPrompt}
            busy={aiBusy}
            message={aiMessage}
            hasPreview={!!aiPreview}
            hasMask={hasMask}
            brush={brush}
            onBrush={setBrush}
            eraser={eraser}
            onEraser={setEraser}
            onClearMask={clearMask}
            onGenerate={(preset) => void generate(preset)}
            onCompare={setAiCompare}
            onDiscard={discardPreview}
            onApply={() => void applyPreview()}
            onClose={() => openTool(tool.key)}
            locked={busy}
          />
        )}
        <div className="image-feature-canvas image-editor-canvas">
          {failed ? (
            <AssetErrorPlaceholder label={label} large />
          ) : !image ? (
            <AssetTypePlaceholder icon="image" label={label} large loading />
          ) : (
            <div
              ref={stageRef}
              className={`image-feature-stage image-editor-stage${drag ? " is-dragging" : ""}${tool ? " is-painting" : ""}${aiBusy ? " is-ai-busy" : ""}`}
              tabIndex={0}
              aria-label={tool ? t("assets.ai_hint_mark") : t("assets.crop_hint_drag")}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={onKeyDown}
            >
              <canvas ref={canvasRef} />
              <canvas ref={maskRef} className="image-ai-mask" hidden={!tool || aiCompare} aria-hidden="true" />
              {!tool && shownCrop && shownCrop.w > 0 && shownCrop.h > 0 && (
                <div className="image-feature-window is-crop" style={{ left: `${shownCrop.x}%`, top: `${shownCrop.y}%`, width: `${shownCrop.w}%`, height: `${shownCrop.h}%` }}>
                  {drag?.type !== "draw" && HANDLES.map((handle) => (
                    <span key={handle} className={`image-feature-handle is-${handle}`} onPointerDown={(event) => onHandleDown(event, handle)} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <p className="image-feature-hint"><Icon name="info" aria-hidden /> {tool ? t("assets.ai_hint_mark") : t("assets.crop_hint_drag")}</p>
      </div>

      <aside className={`image-feature-panel${tool ? " is-disabled" : ""}`} aria-disabled={!!tool}>
        <section className="image-feature-card">
          <h3><Icon name="crop" aria-hidden /> {t("assets.crop_title")}</h3>
          <div className="image-editor-aspects" role="radiogroup" aria-label={t("assets.aspect_ratio")}>
            {ASPECTS.map((item) => (
              <button key={item.key} type="button" role="radio" aria-checked={aspectKey === item.key}
                className={`image-editor-chip${aspectKey === item.key ? " is-active" : ""}`}
                onClick={() => chooseAspect(item.key)}>
                {item.key === "free" ? t("assets.aspect_free") : item.key === "original" ? t("assets.aspect_original") : item.label}
              </button>
            ))}
          </div>
          <div className="image-editor-fields">
            {(["x", "y", "w", "h"] as const).map((field) => (
              <label key={field}>
                <span>{t(`assets.crop_${field}`)}</span>
                <input type="number" min={0} value={cropPixels ? cropPixels[field] : field === "w" ? editedWidth : field === "h" ? editedHeight : 0}
                  onChange={(event) => setCropPixels(field, Number(event.target.value))} />
              </label>
            ))}
          </div>
          <div className="image-feature-actions">
            <button type="button" disabled={!crop} onClick={() => { setCrop(null); setAspectKey("free"); }}>
              <Icon name="crop_free" aria-hidden /> {t("assets.crop_reset")}
            </button>
          </div>
        </section>

        <section className="image-feature-card">
          <h3><Icon name="photo_size_select_large" aria-hidden /> {t("assets.resize_title")}</h3>
          <div className="image-editor-fields is-pair">
            <label>
              <span>{t("assets.target_width")}</span>
              <input type="number" min={0} placeholder={String(cutWidth)} value={targetWidth || ""} onChange={(event) => setResultWidth(Number(event.target.value))} />
            </label>
            <Icon name="link" aria-hidden className="image-editor-ratio-lock" />
            <label>
              <span>{t("assets.target_height")}</span>
              <input type="number" min={0} placeholder={String(cutHeight)} value={targetHeight || ""} onChange={(event) => setResultHeight(Number(event.target.value))} />
            </label>
          </div>
          <div className="image-editor-aspects">
            {[25, 50, 75].map((percent) => (
              <button key={percent} type="button" className="image-editor-chip" onClick={() => setResultWidth((cutWidth * percent) / 100)}>{percent} %</button>
            ))}
            <button type="button" className="image-editor-chip" disabled={!scaled} onClick={() => { setTargetWidth(0); setTargetHeight(0); }}>{t("assets.resize_original")}</button>
          </div>
          {upscale && <p className="image-feature-warning"><Icon name="warning" aria-hidden /> {t("assets.resize_upscale")}</p>}
        </section>

        <section className="image-feature-card image-editor-summary">
          <h3><Icon name="photo" aria-hidden /> {t("assets.edit_result")}</h3>
          <p>
            <span>{naturalWidth} × {naturalHeight} px</span>
            <Icon name="arrow_forward" aria-hidden />
            <strong>{resultWidth} × {resultHeight} px</strong>
          </p>
          <button type="button" className="primary" disabled={!changed || busy || !image} onClick={onSave}>
            <Icon name="save" aria-hidden /> {t("assets.edit_save_version")}
          </button>
          <p className="image-feature-note">{t("assets.edit_version_note")}</p>
        </section>
      </aside>
    </div>
  );
}
