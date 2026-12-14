import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { assetContentURL, getAsset, type Asset } from "../../../api/assets";
import { Modal } from "../../ui/Modal";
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

type Mode = "crop" | "hotspots";
type OverlayKind = "hotspot" | "marker";
type Point = { x: number; y: number };
type Selection = { kind: OverlayKind; id: string };

interface Props {
  assetId: number;
  mode: Mode;
  data: Record<string, unknown>;
  onClose: () => void;
  onApply: (patch: Record<string, unknown>) => void;
  onSelectInternal?: (onPick: (url: string) => void) => void;
}

function newOverlayID(): string {
  return `image-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}

export function ImageEditableModal({ assetId, mode, data, onClose, onApply, onSelectInternal }: Props) {
  const t = useT();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState<ImageCrop | null>(null);
  const [hotspots, setHotspots] = useState<ImageOverlay[]>([]);
  const [markers, setMarkers] = useState<ImageOverlay[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pendingKind, setPendingKind] = useState<OverlayKind | null>(null);
  const [drag, setDrag] = useState<{ start: Point; current: Point } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setPreviewFailed(false);
    setPreviewLoaded(false);
    void getAsset(assetId)
      .then((loaded) => {
        if (active) {
          if (loaded.type !== "image") throw new Error(t("image.not_an_image"));
          if (mode === "crop" && (!loaded.width || !loaded.height)) {
            throw new Error(t("image.crop_missing_dimensions"));
          }
          setAsset(loaded);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          const msg = cause instanceof Error ? cause.message : t("image.load_failed");
          setError(msg);
          pushErrorToast(msg);
        }
      });
    try {
      setCrop(readImageCrop(data.crop));
      setHotspots(readImageOverlays(data.hotspots, "Hotspots"));
      setMarkers(readImageOverlays(data.marker, "Marker"));
    } catch (cause) {
      {
        const msg = cause instanceof Error ? cause.message : t("image.invalid_data");
        setError(msg);
        pushErrorToast(msg);
      }
    }
    return () => { active = false; };
  }, [assetId, data]);

  const imageRatio = asset?.width && asset.height ? asset.width / asset.height : 1;
  const stageWidth = asset ? Math.min(760, window.innerHeight * 0.6 * imageRatio) : 760;
  const stagePoint = (event: React.PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100),
    };
  };

  const updateOverlay = (kind: OverlayKind, id: string, patch: Partial<ImageOverlay>) => {
    const update = (current: ImageOverlay[]) => current.map((item) => item.id === id ? { ...item, ...patch } : item);
    if (kind === "hotspot") setHotspots(update);
    else setMarkers(update);
  };

  const removeOverlay = (kind: OverlayKind, id: string) => {
    if (kind === "hotspot") setHotspots((current) => current.filter((item) => item.id !== id));
    else setMarkers((current) => current.filter((item) => item.id !== id));
    setSelection(null);
  };

  const addOverlay = (kind: OverlayKind, start: Point, end: Point) => {
    const left = Math.min(start.x, end.x);
    const top = Math.min(start.y, end.y);
    const width = kind === "marker" ? 0 : Math.max(1, Math.abs(end.x - start.x));
    const height = kind === "marker" ? 0 : Math.max(1, Math.abs(end.y - start.y));
    const overlay: ImageOverlay = {
      id: newOverlayID(),
      left: Math.min(left, 100 - width),
      top: Math.min(top, 100 - height),
      width,
      height,
      name: "",
      title: "",
      url: "",
    };
    if (kind === "hotspot") setHotspots((current) => [...current, overlay]);
    else setMarkers((current) => [...current, overlay]);
    setSelection({ kind, id: overlay.id });
    setPendingKind(null);
  };

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pendingKind && mode !== "crop") return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture is a convenience for dragging outside the stage;
      // placement still works without it.
    }
    const point = stagePoint(event);
    setDrag({ start: point, current: point });
  };

  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    // Read the point synchronously: React releases currentTarget
    // after the handler, so computing it inside the state updater
    // crashes the whole studio (null.getBoundingClientRect).
    const current = stagePoint(event);
    setDrag((prev) => prev ? { ...prev, current } : null);
  };

  const onStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const end = stagePoint(event);
    if (mode === "crop") {
      const left = Math.min(drag.start.x, end.x);
      const top = Math.min(drag.start.y, end.y);
      const width = Math.max(1, Math.abs(end.x - drag.start.x));
      const height = Math.max(1, Math.abs(end.y - drag.start.y));
      const cropLeft = Math.min(left, 100 - width);
      const cropTop = Math.min(top, 100 - height);
      setCrop({ cropLeft, cropTop, cropWidth: width, cropHeight: height, cropPercent: true });
    } else if (pendingKind) {
      addOverlay(pendingKind, drag.start, end);
    }
    setDrag(null);
  };

  const selectedOverlay = selection
    ? (selection.kind === "hotspot" ? hotspots : markers).find((item) => item.id === selection.id) ?? null
    : null;

  const handleApply = () => {
    if (mode === "crop") {
      onApply({ crop });
      return;
    }
    try {
      onApply(imageOverlayData(hotspots, markers));
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : t("image.link_target_invalid");
      setError(msg);
      pushErrorToast(msg);
    }
  };

  const renderOverlay = (overlay: ImageOverlay, kind: OverlayKind) => {
    const active = selection?.id === overlay.id && selection.kind === kind;
    const style: React.CSSProperties = kind === "marker"
      ? {
          position: "absolute", left: `${overlay.left}%`, top: `${overlay.top}%`,
          width: 18, height: 18, transform: "translate(-50%, -50%)",
          border: active ? "3px solid #fff" : "2px solid #fff", borderRadius: "50%",
          background: active ? "var(--tonkago-color-primary, #246b7a)" : "#df4b32",
          boxShadow: "0 1px 5px #0008", cursor: "pointer",
        }
      : {
          position: "absolute", left: `${overlay.left}%`, top: `${overlay.top}%`,
          width: `${overlay.width}%`, height: `${overlay.height}%`,
          border: active ? "3px solid #246b7a" : "2px solid #df4b32",
          background: "rgba(223, 75, 50, 0.18)", boxSizing: "border-box", cursor: "pointer",
        };
    return (
      <button
        key={`${kind}:${overlay.id}`}
        type="button"
        aria-label={`${kind === "marker" ? "Marker" : "Hotspot"} ${overlay.name || overlay.title || ""}`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setSelection({ kind, id: overlay.id });
        }}
        style={style}
      />
    );
  };

  return (
    <Modal title={mode === "crop" ? t("image.crop_title") : t("image.overlays_title")} onClose={onClose}
      className="brick-settings-modal image-edit-modal" footer={
        <>
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="primary" disabled={!!error || !asset || previewFailed} onClick={handleApply}>{t("common.apply")}</button>
        </>
      }>
        {error && <p role="alert">{error}</p>}
        {!error && asset && (
          <>
            <div className="image-edit-stage-wrap">
              <div
                ref={stageRef}
                className="image-edit-stage"
                style={{
                  width: `min(100%, ${stageWidth}px)`,
                  aspectRatio: `${asset.width || 1} / ${asset.height || 1}`,
                }}
                onPointerDown={onStagePointerDown}
                onPointerMove={onStagePointerMove}
                onPointerUp={onStagePointerUp}
                onPointerCancel={() => setDrag(null)}
              >
                {previewFailed ? (
                  <AssetErrorPlaceholder label={asset.filename} large />
                ) : (
                  <>
                    {!previewLoaded && <AssetTypePlaceholder icon="image" label={asset.filename} large loading />}
                    <img src={assetContentURL(assetId)} alt="" draggable={false} style={previewLoaded ? undefined : { display: "none" }} onLoad={() => setPreviewLoaded(true)} onError={() => setPreviewFailed(true)} />
                  </>
                )}
                {!previewFailed && mode === "crop" && crop && (
                  <div
                    className="image-edit-crop"
                    style={{
                      left: `${crop.cropLeft}%`, top: `${crop.cropTop}%`,
                      width: `${crop.cropWidth}%`, height: `${crop.cropHeight}%`,
                    }}
                  />
                )}
                {!previewFailed && mode === "hotspots" && (
                  <>
                    {hotspots.map((item) => renderOverlay(item, "hotspot"))}
                    {markers.map((item) => renderOverlay(item, "marker"))}
                  </>
                )}
                {!previewFailed && drag && mode === "crop" && (
                  <div
                    className="image-edit-crop image-edit-crop-draft"
                    style={{
                      left: `${Math.min(drag.start.x, drag.current.x)}%`,
                      top: `${Math.min(drag.start.y, drag.current.y)}%`,
                      width: `${Math.abs(drag.current.x - drag.start.x)}%`,
                      height: `${Math.abs(drag.current.y - drag.start.y)}%`,
                    }}
                  />
                )}
              </div>
            </div>
            {mode === "crop" ? (
              <>
                <p className="hint">{t("image.crop_hint")}</p>
                <button type="button" disabled={!crop} onClick={() => setCrop(null)}>{t("image.remove_crop")}</button>
              </>
            ) : (
              <>
                <div className="image-edit-actions">
                  <button type="button" onClick={() => setPendingKind("marker")}>{t("image.set_marker")}</button>
                  <button type="button" onClick={() => setPendingKind("hotspot")}>{t("image.draw_hotspot")}</button>
                  {pendingKind && <span className="hint">{t("image.place_hint", { kind: pendingKind === "marker" ? "Marker" : "Hotspot" })}</span>}
                </div>
                {selectedOverlay && selection && (
                  <div className="image-edit-fields">
                    <label className="brick-setting">
                      <span>{t("common.name")}</span>
                      <input value={selectedOverlay.name} onChange={(event) => updateOverlay(selection.kind, selectedOverlay.id, { name: event.target.value })} />
                    </label>
                    <label className="brick-setting">
                      <span>{t("image.overlay_title_label")}</span>
                      <input value={selectedOverlay.title} onChange={(event) => updateOverlay(selection.kind, selectedOverlay.id, { title: event.target.value })} />
                    </label>
                    <label className="brick-setting">
                      <span>{t("image.link_target_label")}</span>
                      <LinkTargetField value={selectedOverlay.url} onSelectInternal={onSelectInternal} ariaLabel={t("image.link_target_label")} onChange={(url) => {
                        setError(null);
                        updateOverlay(selection.kind, selection.id, { url });
                      }} />
                    </label>
                    <button type="button" onClick={() => removeOverlay(selection.kind, selectedOverlay.id)}>{t("common.remove")}</button>
                  </div>
                )}
                <ul className="image-edit-list">
                  {markers.map((item) => (
                    <li key={`marker:${item.id}`}>
                      <button type="button" onClick={() => setSelection({ kind: "marker", id: item.id })}>
                        {t("image.marker_prefix")} {item.name || item.title || "Unbenannt"}
                      </button>
                    </li>
                  ))}
                  {hotspots.map((item) => (
                    <li key={`hotspot:${item.id}`}>
                      <button type="button" onClick={() => setSelection({ kind: "hotspot", id: item.id })}>
                        {t("image.hotspot_prefix")} {item.name || item.title || "Unbenannt"}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
    </Modal>
  );
}
