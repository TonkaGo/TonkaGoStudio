import { StudioButton } from "../../ui/StudioButton";
import { StudioInput } from "../../ui/StudioFormElements";
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import { apiJson } from "../../../api/client";
import { assetContentURL, getAsset, type Asset } from "../../../api/assets";
import { Modal } from "../../ui/Modal";
import { Icon } from "../../ui/Icon";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { AssetTypePlaceholder } from "../../ui/AssetThumb";
import { pushErrorToast } from "../../ui/toastStore";
import { LinkTargetField } from "./LinkTargetField";
import {
  imageOverlayData,
  readImageCrop,
  readImageOverlays,
  type ImageCrop,
  type ImageOverlay,
} from "./imageEditableData";
import {
  clampRect,
  cropForAspect,
  renditionFrame,
  type Rect,
  type RenditionConfig,
} from "./imageEditableGeometry";

// Image editable features in one dialog: the crop (rendered server-side
// in front of the thumbnail config, so it keeps the thumbnail's aspect
// ratio) and markers/hotspots (points and click areas stored on the
// original image). The part the rendition shows is highlighted, so
// editors see which overlays will be visible on the page.

type Mode = "crop" | "hotspots";
type Tool = "select" | "marker" | "hotspot";
type OverlayKind = "hotspot" | "marker";
type Point = { x: number; y: number };
type Selection = { kind: OverlayKind; id: string };
type Handle = "nw" | "ne" | "sw" | "se";
type Drag =
  | { type: "draw-crop"; start: Point; current: Point }
  | { type: "move-crop"; start: Point; origin: Rect }
  | { type: "resize-crop"; handle: Handle; origin: Rect }
  | { type: "draw-hotspot"; start: Point; current: Point }
  | { type: "move-overlay"; kind: OverlayKind; id: string; start: Point; origin: Rect }
  | { type: "resize-hotspot"; id: string; handle: Handle; origin: Rect };

interface Props {
  assetId: number;
  /** Thumbnail config of the editable ("" = original file). */
  thumbnail?: string;
  mode: Mode;
  data: Record<string, unknown>;
  onClose: () => void;
  onApply: (patch: Record<string, unknown>) => void;
  onSelectInternal?: (onPick: (url: string) => void) => void;
}

const HANDLES: Handle[] = ["nw", "ne", "sw", "se"];

function newOverlayID(): string {
  return `image-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function cropRect(crop: ImageCrop | null): Rect | null {
  return crop ? { x: crop.cropLeft, y: crop.cropTop, w: crop.cropWidth, h: crop.cropHeight } : null;
}

function rectCrop(rect: Rect): ImageCrop {
  const safe = clampRect(rect);
  return { cropLeft: round(safe.x), cropTop: round(safe.y), cropWidth: round(safe.w), cropHeight: round(safe.h), cropPercent: true };
}

function rectStyle(rect: Rect): React.CSSProperties {
  return { left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%` };
}

function ratioText(aspect: number): string {
  for (const [w, h] of [[1, 1], [4, 3], [3, 4], [3, 2], [2, 3], [16, 9], [9, 16], [16, 10], [21, 9], [5, 4], [4, 5]]) {
    if (Math.abs(aspect - w / h) < 0.01) return `${w}:${h}`;
  }
  return aspect.toFixed(2).replace(/\.?0+$/, "") + ":1";
}

export function ImageEditableModal({ assetId, thumbnail = "", mode: initialMode, data, onClose, onApply, onSelectInternal }: Props) {
  const t = useT();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [tool, setTool] = useState<Tool>("select");
  const [asset, setAsset] = useState<Asset | null>(null);
  const [config, setConfig] = useState<RenditionConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState<ImageCrop | null>(null);
  const [hotspots, setHotspots] = useState<ImageOverlay[]>([]);
  const [markers, setMarkers] = useState<ImageOverlay[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setPreviewFailed(false);
    setPreviewLoaded(false);
    void getAsset(assetId)
      .then((loaded) => {
        if (!active) return;
        if (loaded.type !== "image") throw new Error(t("image.not_an_image"));
        if (!loaded.width || !loaded.height) throw new Error(t("image.crop_missing_dimensions"));
        setAsset(loaded);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const msg = cause instanceof Error ? cause.message : t("image.load_failed");
        setError(msg);
        pushErrorToast(msg);
      });
    if (thumbnail) {
      // The rendition config decides the visible frame and the crop's
      // aspect ratio; without it the dialog works on the free image.
      void apiJson<RenditionConfig[]>("/thumbnails")
        .then((configs) => { if (active) setConfig(configs.find((item) => item.name === thumbnail) ?? null); })
        .catch(() => undefined);
    }
    try {
      setCrop(readImageCrop(data.crop));
      setHotspots(readImageOverlays(data.hotspots, "Hotspots"));
      setMarkers(readImageOverlays(data.marker, "Marker"));
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : t("image.invalid_data");
      setError(msg);
      pushErrorToast(msg);
    }
    return () => { active = false; };
  }, [assetId, data, thumbnail]);

  const imageWidth = asset?.width ?? 1;
  const imageHeight = asset?.height ?? 1;
  const focus = useMemo(() => {
    const metadata = (asset?.metadata ?? {}) as { focus_x?: number; focus_y?: number };
    if (metadata.focus_x === undefined && metadata.focus_y === undefined) return { x: 0, y: 0 };
    return { x: metadata.focus_x ?? 50, y: metadata.focus_y ?? 50 };
  }, [asset]);
  // Fixed-size focus/stretch renditions keep their aspect ratio: the
  // crop is locked to it, so nothing gets cut off or distorted later.
  const outputAspect = config && !config.transformations?.length && !config.pipeline_only
    && (config.mode === "focus" || config.mode === "stretch") && config.width > 0 && config.height > 0
    ? config.width / config.height
    : null;
  const currentCrop = cropRect(crop);
  const frame = useMemo(
    () => renditionFrame(config, imageWidth, imageHeight, focus, currentCrop),
    [config, imageWidth, imageHeight, focus, crop],
  );
  const frameIsPartial = frame.w < 99.9 || frame.h < 99.9;

  const stagePoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100),
    };
  };

  const listFor = (kind: OverlayKind) => (kind === "hotspot" ? hotspots : markers);
  const setListFor = (kind: OverlayKind) => (kind === "hotspot" ? setHotspots : setMarkers);

  const updateOverlay = useCallback((kind: OverlayKind, id: string, patch: Partial<ImageOverlay>) => {
    const update = (current: ImageOverlay[]) => current.map((item) => item.id === id ? { ...item, ...patch } : item);
    if (kind === "hotspot") setHotspots(update);
    else setMarkers(update);
  }, []);

  const removeOverlay = (kind: OverlayKind, id: string) => {
    setListFor(kind)((current) => current.filter((item) => item.id !== id));
    setSelection(null);
  };

  const addOverlay = (kind: OverlayKind, rect: Rect) => {
    const overlay: ImageOverlay = {
      id: newOverlayID(),
      left: round(rect.x), top: round(rect.y),
      width: kind === "marker" ? 0 : round(rect.w), height: kind === "marker" ? 0 : round(rect.h),
      name: "", title: "", url: "",
    };
    setListFor(kind)((current) => [...current, overlay]);
    setSelection({ kind, id: overlay.id });
    setTool("select");
  };

  const capture = (event: ReactPointerEvent<HTMLElement>) => {
    try {
      stageRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Capture only keeps the drag alive outside the stage.
    }
  };

  const onStagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const point = stagePoint(event);
    event.preventDefault();
    stageRef.current?.focus({ preventScroll: true });
    if (mode === "crop") {
      capture(event);
      if (currentCrop && point.x >= currentCrop.x && point.x <= currentCrop.x + currentCrop.w
        && point.y >= currentCrop.y && point.y <= currentCrop.y + currentCrop.h) {
        setDrag({ type: "move-crop", start: point, origin: currentCrop });
      } else {
        setDrag({ type: "draw-crop", start: point, current: point });
      }
      return;
    }
    if (tool === "marker") {
      addOverlay("marker", { x: point.x, y: point.y, w: 0, h: 0 });
      return;
    }
    if (tool === "hotspot") {
      capture(event);
      setDrag({ type: "draw-hotspot", start: point, current: point });
      return;
    }
    setSelection(null);
  };

  const startOverlayDrag = (event: ReactPointerEvent<HTMLElement>, kind: OverlayKind, overlay: ImageOverlay) => {
    if (mode !== "hotspots" || tool !== "select" || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    stageRef.current?.focus({ preventScroll: true });
    setSelection({ kind, id: overlay.id });
    setDrag({
      type: "move-overlay", kind, id: overlay.id, start: stagePoint(event),
      origin: { x: overlay.left, y: overlay.top, w: overlay.width, h: overlay.height },
    });
  };

  const startHandleDrag = (event: ReactPointerEvent<HTMLElement>, handle: Handle, target: { crop: true } | { hotspot: ImageOverlay }) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    capture(event);
    if ("crop" in target) {
      if (currentCrop) setDrag({ type: "resize-crop", handle, origin: currentCrop });
      return;
    }
    const { hotspot } = target;
    setDrag({ type: "resize-hotspot", id: hotspot.id, handle, origin: { x: hotspot.left, y: hotspot.top, w: hotspot.width, h: hotspot.height } });
  };

  // Resizing keeps the opposite corner fixed; with a locked aspect the
  // height follows the width.
  const resized = (origin: Rect, handle: Handle, point: Point, aspect: number | null): Rect => {
    const anchorX = handle.includes("w") ? origin.x + origin.w : origin.x;
    const anchorY = handle.includes("n") ? origin.y + origin.h : origin.y;
    let w = Math.max(1, Math.abs(point.x - anchorX));
    let h = Math.max(1, Math.abs(point.y - anchorY));
    if (aspect) {
      const percentAspect = aspect * imageHeight / imageWidth; // w% / h%
      h = w / percentAspect;
      const maxH = handle.includes("n") ? anchorY : 100 - anchorY;
      if (h > maxH) { h = maxH; w = h * percentAspect; }
      const maxW = handle.includes("w") ? anchorX : 100 - anchorX;
      if (w > maxW) { w = maxW; h = w / percentAspect; }
    }
    return {
      x: handle.includes("w") ? anchorX - w : anchorX,
      y: handle.includes("n") ? anchorY - h : anchorY,
      w, h,
    };
  };

  const drawnRect = (start: Point, current: Point, aspect: number | null): Rect => {
    if (!aspect) {
      return { x: Math.min(start.x, current.x), y: Math.min(start.y, current.y), w: Math.abs(current.x - start.x), h: Math.abs(current.y - start.y) };
    }
    const handle: Handle = `${current.y < start.y ? "n" : "s"}${current.x < start.x ? "w" : "e"}` as Handle;
    return resized({ x: start.x, y: start.y, w: 0, h: 0 }, handle, current, aspect);
  };

  const onStagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const point = stagePoint(event);
    switch (drag.type) {
      case "draw-crop":
      case "draw-hotspot":
        setDrag({ ...drag, current: point });
        break;
      case "move-crop": {
        const dx = point.x - drag.start.x;
        const dy = point.y - drag.start.y;
        setCrop(rectCrop({ ...drag.origin, x: clamp(drag.origin.x + dx, 0, 100 - drag.origin.w), y: clamp(drag.origin.y + dy, 0, 100 - drag.origin.h) }));
        break;
      }
      case "resize-crop":
        setCrop(rectCrop(resized(drag.origin, drag.handle, point, outputAspect)));
        break;
      case "move-overlay": {
        const dx = point.x - drag.start.x;
        const dy = point.y - drag.start.y;
        updateOverlay(drag.kind, drag.id, {
          left: round(clamp(drag.origin.x + dx, 0, 100 - drag.origin.w)),
          top: round(clamp(drag.origin.y + dy, 0, 100 - drag.origin.h)),
        });
        break;
      }
      case "resize-hotspot": {
        const next = clampRect(resized(drag.origin, drag.handle, point, null));
        updateOverlay("hotspot", drag.id, { left: round(next.x), top: round(next.y), width: round(next.w), height: round(next.h) });
        break;
      }
    }
  };

  const onStagePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const point = stagePoint(event);
    if (drag.type === "draw-crop") {
      const rect = drawnRect(drag.start, point, outputAspect);
      if (rect.w >= 1 && rect.h >= 1) setCrop(rectCrop(rect));
    } else if (drag.type === "draw-hotspot") {
      let rect = drawnRect(drag.start, point, null);
      if (rect.w < 2 || rect.h < 2) {
        // A click places a default-sized area around the point.
        rect = clampRect({ x: point.x - 6, y: point.y - 6, w: 12, h: 12 });
        rect = { ...rect, x: clamp(rect.x, 0, 100 - rect.w), y: clamp(rect.y, 0, 100 - rect.h) };
      }
      addOverlay("hotspot", rect);
    }
    setDrag(null);
  };

  const onStageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (mode === "hotspots" && selection && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      removeOverlay(selection.kind, selection.id);
      return;
    }
    const step = event.shiftKey ? 5 : 0.5;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    if (mode === "crop" && currentCrop) {
      setCrop(rectCrop({ ...currentCrop, x: clamp(currentCrop.x + delta[0], 0, 100 - currentCrop.w), y: clamp(currentCrop.y + delta[1], 0, 100 - currentCrop.h) }));
    } else if (mode === "hotspots" && selectedOverlay && selection) {
      updateOverlay(selection.kind, selectedOverlay.id, {
        left: round(clamp(selectedOverlay.left + delta[0], 0, 100 - selectedOverlay.width)),
        top: round(clamp(selectedOverlay.top + delta[1], 0, 100 - selectedOverlay.height)),
      });
    }
  };

  const selectedOverlay = selection ? listFor(selection.kind).find((item) => item.id === selection.id) ?? null : null;

  const handleApply = () => {
    try {
      onApply({ crop, ...imageOverlayData(hotspots, markers) });
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : t("image.link_target_invalid");
      setError(msg);
      pushErrorToast(msg);
    }
  };

  const inFrame = (overlay: ImageOverlay, kind: OverlayKind) => kind === "marker"
    ? overlay.left >= frame.x && overlay.left <= frame.x + frame.w && overlay.top >= frame.y && overlay.top <= frame.y + frame.h
    : overlay.left < frame.x + frame.w && overlay.left + overlay.width > frame.x && overlay.top < frame.y + frame.h && overlay.top + overlay.height > frame.y;

  const overlayLabel = (overlay: ImageOverlay) => overlay.name || overlay.title || t("image.untitled");
  const numbered = [
    ...markers.map((item, index) => ({ item, kind: "marker" as const, number: index + 1 })),
    ...hotspots.map((item, index) => ({ item, kind: "hotspot" as const, number: index + 1 })),
  ];

  const draftRect = drag && (drag.type === "draw-crop" || drag.type === "draw-hotspot")
    ? drawnRect(drag.start, drag.current, drag.type === "draw-crop" ? outputAspect : null)
    : null;
  const windowRect = mode === "crop" ? (draftRect ?? currentCrop) : (frameIsPartial ? frame : null);
  const stageCursor = mode === "crop" ? "crosshair" : tool === "select" ? "default" : "crosshair";
  const configLabel = thumbnail || t("image.original_file");

  return (
    <Modal
      title={mode === "crop" ? t("image.crop_title") : t("image.overlays_title")}
      onClose={onClose}
      dismissOnBackdrop={false}
      className="image-feature-modal"
      footer={
        <>
          <span className="image-feature-footer-hint">{t("image.keys_hint")}</span>
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <StudioButton variant="primary" disabled={!!error || !asset || previewFailed} onClick={handleApply}>{t("common.apply")}</StudioButton>
        </>
      }
    >
      {error && <p role="alert" className="selector-alert">{error}</p>}
      {!error && asset && (
        <div className="image-feature-layout">
          <div className="image-feature-main">
            <div className="image-feature-toolbar">
              <div className="selector-kinds" role="tablist" aria-label={t("image.mode_label")}>
                {([["crop", "crop", "image.mode_crop"], ["hotspots", "location_on", "image.mode_overlays"]] as const).map(([value, icon, label]) => (
                  <button key={value} type="button" role="tab" aria-selected={mode === value}
                    className={`selector-kind${mode === value ? " is-active" : ""}`}
                    onClick={() => { setMode(value); setDrag(null); }}>
                    <Icon name={icon} aria-hidden /> {t(label)}
                  </button>
                ))}
              </div>
              {mode === "hotspots" && (
                <div className="image-feature-tools" role="toolbar" aria-label={t("image.tools_label")}>
                  {([["select", "arrow_selector_tool", "image.tool_select"], ["marker", "add_location", "image.tool_marker"], ["hotspot", "highlight_alt", "image.tool_hotspot"]] as const).map(([value, icon, label]) => (
                    <button key={value} type="button" aria-pressed={tool === value}
                      className={`image-feature-tool${tool === value ? " is-active" : ""}`}
                      title={t(label)} onClick={() => setTool(value)}>
                      <Icon name={icon} aria-hidden /> <span>{t(label)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="image-feature-canvas">
              <div
                ref={stageRef}
                className={`image-feature-stage${drag ? " is-dragging" : ""}`}
                style={{ cursor: stageCursor }}
                tabIndex={0}
                aria-label={mode === "crop" ? t("image.crop_hint") : t(`image.hint_${tool}`)}
                onPointerDown={onStagePointerDown}
                onPointerMove={onStagePointerMove}
                onPointerUp={onStagePointerUp}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={onStageKeyDown}
              >
                {previewFailed ? (
                  <AssetErrorPlaceholder label={asset.filename} large />
                ) : (
                  <>
                    {!previewLoaded && <AssetTypePlaceholder icon="image" label={asset.filename} large loading />}
                    <img src={assetContentURL(assetId)} alt="" draggable={false}
                      style={previewLoaded ? undefined : { display: "none" }}
                      onLoad={() => setPreviewLoaded(true)} onError={() => setPreviewFailed(true)} />
                  </>
                )}
                {previewLoaded && windowRect && (
                  <div className={`image-feature-window${mode === "crop" ? " is-crop" : " is-frame"}`} style={rectStyle(windowRect)}>
                    {mode === "crop" && !draftRect && currentCrop && HANDLES.map((handle) => (
                      <span key={handle} className={`image-feature-handle is-${handle}`}
                        onPointerDown={(event) => startHandleDrag(event, handle, { crop: true })} />
                    ))}
                  </div>
                )}
                {previewLoaded && mode === "hotspots" && numbered.map(({ item, kind, number }) => {
                  const active = selection?.id === item.id && selection.kind === kind;
                  const outside = !inFrame(item, kind);
                  return (
                    <div
                      key={`${kind}:${item.id}`}
                      className={`image-feature-${kind}${active ? " is-active" : ""}${outside ? " is-outside" : ""}`}
                      style={kind === "marker" ? { left: `${item.left}%`, top: `${item.top}%` } : rectStyle({ x: item.left, y: item.top, w: item.width, h: item.height })}
                      title={overlayLabel(item)}
                      onPointerDown={(event) => startOverlayDrag(event, kind, item)}
                    >
                      <span className="image-feature-badge">{kind === "marker" ? number : `H${number}`}</span>
                      {kind === "hotspot" && active && tool === "select" && HANDLES.map((handle) => (
                        <span key={handle} className={`image-feature-handle is-${handle}`}
                          onPointerDown={(event) => startHandleDrag(event, handle, { hotspot: item })} />
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="image-feature-hint">
              <Icon name="info" aria-hidden />
              {mode === "crop" ? t("image.crop_hint") : t(`image.hint_${tool}`)}
            </p>
          </div>

          <aside className="image-feature-panel">
            {mode === "crop" ? (
              <>
                <section className="image-feature-card">
                  <h3>{t("image.crop_format")}</h3>
                  <p className="image-feature-ratio">
                    <Icon name={outputAspect ? "aspect_ratio" : "crop_free"} aria-hidden />
                    {outputAspect ? t("image.crop_ratio", { ratio: ratioText(outputAspect), name: configLabel }) : t("image.crop_free")}
                  </p>
                  {currentCrop ? (
                    <dl className="image-feature-values">
                      <dt>X</dt><dd>{round(currentCrop.x)} %</dd>
                      <dt>Y</dt><dd>{round(currentCrop.y)} %</dd>
                      <dt>{t("image.width")}</dt><dd>{Math.round(currentCrop.w / 100 * imageWidth)} px</dd>
                      <dt>{t("image.height")}</dt><dd>{Math.round(currentCrop.h / 100 * imageHeight)} px</dd>
                    </dl>
                  ) : (
                    <p className="image-feature-empty">{t("image.crop_none")}</p>
                  )}
                  <div className="image-feature-actions">
                    <StudioButton icon="fit_screen" onClick={() => setCrop(rectCrop(cropForAspect(outputAspect, imageWidth, imageHeight, focus)))}>
                      {t("image.crop_full")}
                    </StudioButton>
                    <button type="button" className="is-danger" disabled={!crop} onClick={() => setCrop(null)}>
                      <Icon name="crop_free" aria-hidden /> {t("image.remove_crop")}
                    </button>
                  </div>
                </section>
                <p className="image-feature-note">{t("image.crop_note")}</p>
              </>
            ) : (
              <>
                <section className="image-feature-card">
                  <h3>{t("image.overlays_list")} <span className="studio-pill">{markers.length + hotspots.length}</span></h3>
                  {numbered.length === 0 ? (
                    <p className="image-feature-empty">{t("image.overlays_empty")}</p>
                  ) : (
                    <ul className="image-feature-list">
                      {numbered.map(({ item, kind, number }) => {
                        const active = selection?.id === item.id && selection.kind === kind;
                        return (
                          <li key={`${kind}:${item.id}`} className={active ? "is-active" : undefined}>
                            <button type="button" className="image-feature-list-item" onClick={() => { setSelection({ kind, id: item.id }); setTool("select"); }}>
                              <span className={`image-feature-list-badge is-${kind}`}>{kind === "marker" ? number : `H${number}`}</span>
                              <span className="image-feature-list-label">{overlayLabel(item)}</span>
                              {item.url && <Icon name="link" aria-hidden />}
                              {!inFrame(item, kind) && <Icon name="visibility_off" aria-hidden />}
                            </button>
                            <button type="button" className="image-feature-list-remove" aria-label={t("common.remove")} title={t("common.remove")}
                              onClick={() => removeOverlay(kind, item.id)}>
                              <Icon name="delete" aria-hidden />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
                {selectedOverlay && selection && (
                  <section className="image-feature-card image-feature-fields">
                    <h3>{selection.kind === "marker" ? t("image.kind_marker") : t("image.kind_hotspot")}</h3>
                    {!inFrame(selectedOverlay, selection.kind) && <p className="image-feature-warning"><Icon name="visibility_off" aria-hidden /> {t("image.outside_frame")}</p>}
                    <label>
                      <span>{t("common.name")}</span>
                      <StudioInput value={selectedOverlay.name} onChange={(event) => updateOverlay(selection.kind, selectedOverlay.id, { name: event.target.value })} />
                    </label>
                    <label>
                      <span>{t("image.overlay_title_label")}</span>
                      <StudioInput value={selectedOverlay.title} placeholder={t("image.overlay_title_placeholder")} onChange={(event) => updateOverlay(selection.kind, selectedOverlay.id, { title: event.target.value })} />
                    </label>
                    <label>
                      <span>{t("image.link_target_label")}</span>
                      <LinkTargetField value={selectedOverlay.url} onSelectInternal={onSelectInternal} ariaLabel={t("image.link_target_label")} onChange={(url) => {
                        setError(null);
                        updateOverlay(selection.kind, selection.id, { url });
                      }} />
                    </label>
                  </section>
                )}
                <p className="image-feature-note">
                  {frameIsPartial ? t("image.frame_hint", { name: configLabel }) : t("image.overlays_info")}
                </p>
              </>
            )}
          </aside>
        </div>
      )}
    </Modal>
  );
}
