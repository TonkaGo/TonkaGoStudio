// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { apiFetch } from "../../../api/client";
import {
  assetContentURL,
  getAsset,
  listAssetChildren,
  listAssetVersions,
  renameAsset,
  updateAssetMetadata,
  type Asset,
  type AssetMetadata,
  type AssetVersionRow,
} from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { messageOf } from "../../shared/messages";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { apiJson } from "../../../api/client";
import { AssetThumb, AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { formatSize, thumbnailURL } from "./AssetGridTab";
import { ActionFooter } from "../../ui/ActionFooter";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { AssetVersionsPanel } from "./AssetVersionsPanel";
import { AssetMoreMenu } from "./AssetMoreMenu";
import { uiAlert, uiPrompt } from "../../ui/dialogs";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { SettingsSidebar } from "../../ui/SettingsSidebar";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { Icon } from "../../ui/Icon";
import { ZoomBar } from "../../ui/ZoomBar";
import { EditorShell } from "../../ui/EditorShell";

interface Props {
  assetId: number;
}

type Section = "vorschau" | "metadaten" | "bearbeiten" | "versionen" | ExtrasSection;

export function AssetTab({ assetId }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === state.activeKey && tab.dirty));
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);
  const { foreignHolder, takeover } = useEditLock("asset", assetId);
  // Staged properties flush inside the asset save (same dirty
  // flow as metadata — no separate save button).
  const propertiesSaveRef = useRef<(() => Promise<void>) | null>(null);
  const onPropertiesDirtyChange = useCallback((dirty: boolean) => {
    if (dirty) setDirty(activeKey, true);
  }, [setDirty, activeKey]);

  // Same header helpers as the document/object editors: ID jump
  // opens another asset tab, locate asks the tree to show this one.
  const openTab = useOpenTab();
  const jumpToID = (target: number) => {
    openTab({ kind: "asset", title: `ID ${target}`, ref: target });
  };
  const locateInTree = () => {
    document.dispatchEvent(new CustomEvent("tonkago:show-section", { detail: { section: "assets" } }));
    window.setTimeout(() => {
      document.dispatchEvent(new CustomEvent("tonkago:locate-asset", { detail: { id: assetId } }));
    }, 60);
  };

  const [asset, setAsset] = useState<Asset | null>(null);
  const [versions, setVersions] = useState<AssetVersionRow[]>([]);
  const [section, setSection] = useState<Section>("vorschau");
  // Download sidebar: controlled like the document settings
  // sidebar so collapsing hands its width to the content.
  const [downloadOpen, setDownloadOpen] = useState(true);
  // First video thumbnail config for video poster previews in the
  // children list; null when none exists.
  const [videoPosterConfig, setVideoPosterConfig] = useState<string | null>(null);
  const [videoConfigs, setVideoConfigs] = useState<{ name: string }[]>([]);
  // Main preview load failure (missing/corrupt source file): shows
  // the error placeholder instead of a broken image.
  const [previewFailed, setPreviewFailed] = useState(false);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(100);
  // Die eingepasste Breite bei 100 % — der Zoom skaliert relativ zu
  // ihr (nicht zur Originalgröße). Wird bei 100 % gemessen.
  const previewMediaRef = useRef<HTMLImageElement & HTMLVideoElement>(null);
  // Größe der Vorschaufläche und die echte Größe des Mediums (Bild oder Video,
  // beim Laden gelesen; Hoch- und Querformat). 100 % = das ganze Medium passt
  // in die Fläche (an beiden Achsen, nie vergrößert); der Zoom skaliert von dort.
  const [previewStage, setPreviewStage] = useState({ w: 0, h: 0 });
  const [previewNatural, setPreviewNatural] = useState({ w: 0, h: 0 });

  // Beim Asset-Wechsel zurück auf 100 %.
  useEffect(() => {
    setPreviewZoom(100);
    setPreviewNatural({ w: 0, h: 0 });
  }, [assetId]);

  // Flächengröße messen (auch bei Resize), sobald das Medium geladen ist.
  useEffect(() => {
    if (!previewLoaded) return;
    const stage = previewMediaRef.current?.parentElement;
    if (!stage) return;
    const measure = () => setPreviewStage({ w: stage.clientWidth, h: stage.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [previewLoaded, assetId]);

  // Beim Laden die Originalgröße lesen (Bild: natural*, Video: video*).
  const measurePreviewMedia = (element: HTMLImageElement | HTMLVideoElement) => {
    const isVideo = element instanceof HTMLVideoElement;
    const w = isVideo ? element.videoWidth : element.naturalWidth;
    const h = isVideo ? element.videoHeight : element.naturalHeight;
    setPreviewNatural({ w: w || asset?.width || 0, h: h || asset?.height || 0 });
    setPreviewLoaded(true);
  };

  // Basisskala: das Medium passt ganz in die Fläche, nie vergrößert.
  const previewScale =
    previewNatural.w > 0 && previewNatural.h > 0 && previewStage.w > 0 && previewStage.h > 0
      ? Math.min(1, previewStage.w / previewNatural.w, previewStage.h / previewNatural.h)
      : 0;

  const previewStyle = (loaded: boolean): CSSProperties => {
    const display = loaded ? undefined : "none";
    if (previewScale > 0) {
      const width = (previewNatural.w * previewScale * previewZoom) / 100;
      return { width: `${width}px`, height: "auto", maxWidth: "none", maxHeight: "none", display };
    }
    return { maxWidth: "100%", maxHeight: "100%", width: "auto", height: "auto", display };
  };
  // Zentriert: das Medium liegt mittig in der Fläche; ist es größer, scrollt die Fläche.
  const previewStageStyle: CSSProperties = {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    overflow: "auto",
    height: "calc(100vh - 14rem)",
    minHeight: "240px",
  };
  const [reloadNonce, setReloadNonce] = useState(0);
  useEffect(() => {
    setPreviewFailed(false);
    setPreviewLoaded(false);
    setDownloadChoice("original");
  }, [assetId]);
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ name: string }[]>("/video-thumbnails")
      .then((configs) => {
        if (!cancelled) {
          setVideoConfigs(configs ?? []);
          if (configs.length > 0) {
            setVideoPosterConfig(configs[0].name);
          }
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
 // Download panel (editor-style right rail): the named download
  // choice (original or a thumbnail config) plus a one-off custom
  // variant form rendered by /assets/{id}/download.
  const [downloadConfigs, setDownloadConfigs] = useState<{ name: string }[]>([]);
  const [downloadChoice, setDownloadChoice] = useState<string>("original");
  const [customWidth, setCustomWidth] = useState("");
  const [customHeight, setCustomHeight] = useState("");
  const [customQuality, setCustomQuality] = useState("82");
  const [customMode, setCustomMode] = useState("fit");
  const [customFormat, setCustomFormat] = useState("auto");
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ name: string }[]>("/thumbnails")
      .then((configs) => {
        if (!cancelled) setDownloadConfigs(configs ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const downloadHref = (variant: "original" | "config" | "custom"): string => {
    if (variant === "original") {
      return `${assetContentURL(assetId)}?download=1`;
    }
    if (variant === "config") {
      // Image configs render image thumbnails; video configs render
      // transcoded renditions — never mix the two families.
      return asset?.type === "video"
        ? `/admin/api/v1/assets/${assetId}/video/${encodeURIComponent(downloadChoice)}`
        : `/admin/api/v1/assets/${assetId}/thumb/${encodeURIComponent(downloadChoice)}`;
    }
    const params = new URLSearchParams({
      width: String(customWidth || asset?.width || ""),
      height: String(customHeight || asset?.height || ""),
      mode: customMode,
      format: customFormat,
      quality: customQuality || "82",
    });
    return `/admin/api/v1/assets/${assetId}/download?${params.toString()}`;
  };

  const [metadata, setMetadata] = useState<AssetMetadata>({});

  const [busy, setBusy] = useState(false);
  // Image editor state: rotation (degrees clockwise, quarter
  // turns) is applied by the server before the crop rectangle,
 // which addresses the ROTATED image (Editor editor order).
  const [editForm, setEditForm] = useState({ rotate: 0, crop_x: 0, crop_y: 0, crop_w: 0, crop_h: 0, width: 0, height: 0 });
  // Focus-point placement mode in the preview (toggle; the picked
  // point only reaches the server with the footer save).
  const [focusMode, setFocusMode] = useState(false);

  const load = () => {
    void getAsset(assetId)
      .then((loaded) => {
        setAsset(loaded);
        setMetadata((loaded.metadata as AssetMetadata) ?? {});
      })
      .catch((err) => pushErrorToast(messageOf(err)));
    void listAssetVersions(assetId).then(setVersions);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  if (!asset) {
    return <div className="asset-tab"></div>;
  }

  // Folders have no preview/metadata/versions — the tab lists the folder
  // contents instead (editor-style folder view).
  if (asset.type === "folder") {
    return <FolderView asset={asset} videoPosterConfig={videoPosterConfig} />;
  }

  const patch = (entry: Partial<AssetMetadata>) => {
    setMetadata((current) => ({ ...current, ...entry }));
    setDirty(activeKey, true);
  };

  const save = async () => {
    setBusy(true);
    try {
      if (propertiesSaveRef.current) {
        await propertiesSaveRef.current();
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
      return;
    }
   ;
    try {
      const updated = await updateAssetMetadata(csrfToken ?? "", assetId, metadata);
      setAsset(updated);
      setVersions(await listAssetVersions(assetId));
      useToastStore.getState().push(t("assets.meta_saved"), "success");
      setDirty(activeKey, false);
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  // Veröffentlichen (like pages): persist the current state
  // (metadata incl. focus point, staged properties) and make
  // it the live version. Assets have no publish flag — a
  // saved state is current right away; image edits go through
  // saveEdit (new binary version) instead.
  const publishAsset = async () => {
    await save();
    setVersions(await listAssetVersions(assetId).catch(() => versions));
  };

  const saveEdit = async () => {
    setBusy(true);
   ;
    try {
      await apiFetch(`/assets/${assetId}/edit`, {
        method: "POST",
        body: JSON.stringify(editForm),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("assets.edit_saved_version"), "success");
      setDirty(activeKey, false);
      setEditForm({ rotate: 0, crop_x: 0, crop_y: 0, crop_w: 0, crop_h: 0, width: 0, height: 0 });
      load();
      setSection("vorschau");
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  const renameViaMenu = async () => {
    const newName = await uiPrompt(t("tree.rename_prompt"), asset?.filename ?? "", { title: t("common.rename") });
    if (!newName || !asset || newName === asset.filename) {
      return;
    }
    try {
      await renameAsset(csrfToken ?? "", assetId, newName);
      notifyTreeChanged();
      load();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
    }
  };

  const remove = async () => {
    setBusy(true);
   ;
    try {
      await deleteAssetWithForcePrompt(csrfToken ?? "", assetId);
      setDirty(activeKey, false);
      forceClose(activeKey);
    } catch (err) {
      pushErrorToast(messageOf(err));;
      setBusy(false);
    }
  };

  const alt = metadata.alt ?? {};
  const isImage = asset.type === "image";
  const isVideo = asset.type === "video";
  const isPDF = asset.mime_type === "application/pdf";
  const isMedia = asset.mime_type.startsWith("video/") || asset.mime_type.startsWith("audio/");
  // Download choices by asset family: images offer image thumbnail
  // configs, videos offer video rendition configs, everything else
  // (documents, audio, …) only the original download.
  const downloadOptions = isVideo ? videoConfigs : isImage ? downloadConfigs : [];

  return (
    <EditorShell className="asset-tab" header={<>
      <div className="studio-toast-host" data-studio-toast-host="active" aria-hidden />

      {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
    </>} footer={<>
        <ActionFooter label={t("assets.actions")} info={<>
            <button
              type="button"
              className="document-footer-reload"
              aria-label={t("assets.reload")}
              title={t("assets.reload")}
              disabled={busy}
              onClick={() => {
                setPreviewFailed(false);
                setPreviewLoaded(false);
                setReloadNonce((current) => current + 1);
                load();
              }}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <AssetMoreMenu
              asset={asset}
              onRename={() => void renameViaMenu()}
              onDelete={() => void remove()}
              onChanged={() => load()}
            />
            <strong title={asset.path}>{asset.path}</strong>
            {isDirty && <span>{t("common.unsaved")}</span>}
          </>}>
            <button type="button" disabled={busy} onClick={() => void save()}>
              <Icon name="save" aria-hidden /> {t("common.save")}
            </button>
            {section === "bearbeiten" && isImage ? (
              <button type="button" className="primary" disabled={busy} onClick={() => void saveEdit()}>
                <Icon name="publish" aria-hidden /> {t("documents.publish")}
              </button>
            ) : (
              <button type="button" className="primary" disabled={busy} onClick={() => void publishAsset()}>
                <Icon name="publish" aria-hidden /> {t("documents.publish")}
              </button>
            )}
            {section === "metadaten" && (
              <button type="button" disabled={busy} onClick={() => void remove()}>{t("common.delete")}</button>
            )}
        </ActionFooter>
    </>}>
      <div className="asset-shell asset-shell-with-download">
        <div className="asset-tab-head">
          <SectionSubnav
            items={assetSections(isImage, (key) => t(key as never, undefined as never))}
            activeKey={section}
            onSelect={setSection}
            ariaLabel={t("assets.sections")}
            controlsId="asset-panel-content"
          />
          <ElementIdJump
            elementId={assetId}
            path={asset.path}
            onJump={jumpToID}
            onLocate={locateInTree}
          />
        </div>
        <div id="asset-panel-content" className="asset-panel-content" role="tabpanel">
          <div className={`asset-edit-layout${downloadOpen ? "" : " asset-edit-layout-collapsed"}`}>
            <div className="asset-edit-main">
        <div className="asset-content">
          {section === "vorschau" && (
            <div className="asset-preview-viewport">
              <div className="asset-preview">
              {isImage && previewFailed ? (
                <AssetErrorPlaceholder label={asset.filename} large />
              ) : isImage && focusMode ? (
                // Fokus-Modus: die kompakte Bühne mit klickbarem Fokuspunkt.
                <div
                  className="focus-stage focus-stage-active"
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    const x = ((event.clientX - rect.left) / rect.width) * 100;
                    const y = ((event.clientY - rect.top) / rect.height) * 100;
                    patch({ focus_x: Math.max(0, Math.min(100, x)), focus_y: Math.max(0, Math.min(100, y)) });
                  }}
                >
                  {!previewLoaded && <AssetTypePlaceholder icon="image" label={asset.filename} large loading />}
                  <img key={reloadNonce} src={assetContentURL(assetId)} alt={alt.de ?? asset.filename} style={previewLoaded ? undefined : { display: "none" }} onLoad={() => setPreviewLoaded(true)} onError={() => setPreviewFailed(true)} />
                  {previewLoaded && (
                    <span
                      className="focus-crosshair"
                      style={{
                        left: `${metadata.focus_x ?? 50}%`,
                        top: `${metadata.focus_y ?? 50}%`,
                      }}
                    />
                  )}
                </div>
              ) : isImage ? (
                // Normale Ansicht: bei 100% passt das Bild komplett in
                // die Vorschaufläche (contain), darüber skaliert der
                // Zoom die Breite (scrollbar, nichts wird abgeschnitten).
                <div className="asset-zoom-stage" style={previewStageStyle}>
                  {!previewLoaded && <AssetTypePlaceholder icon="image" label={asset.filename} large loading />}
                  <img
                    key={reloadNonce}
                    ref={previewMediaRef}
                    src={assetContentURL(assetId)}
                    alt={alt.de ?? asset.filename}
                    style={previewStyle(previewLoaded)}
                    onLoad={(event) => measurePreviewMedia(event.currentTarget)}
                    onError={() => setPreviewFailed(true)}
                  />
                </div>
              ) : isPDF ? (
                <iframe title={asset.filename} src={assetContentURL(assetId)} className="asset-pdf-preview" />
              ) : isMedia ? (
                <div className="asset-zoom-stage" style={previewStageStyle}>
                  {!previewLoaded && <AssetTypePlaceholder icon="movie" label={asset.filename} large loading />}
                  <video
                    ref={previewMediaRef}
                    controls
                    preload="metadata"
                    src={assetContentURL(assetId)}
                    style={previewStyle(previewLoaded)}
                    onLoadedMetadata={(event) => measurePreviewMedia(event.currentTarget)}
                  />
                </div>
              ) : (
                <p className="hint">{asset.mime_type}</p>
              )}
              {isImage && focusMode && (
                <p className="hint">{t("assets.focus_hint_short")}</p>
              )}
              </div>
              {(isImage || isMedia) && (
                <div className="asset-preview-zoombar-fixed">
                  <ZoomBar value={previewZoom} onChange={setPreviewZoom} aria-label={t("assets.preview_zoom")} />
                </div>
              )}
            </div>
          )}

          {section === "metadaten" && (
            <div className="asset-form">
              <label>
                {t("assets.alt_text_de")}
                <input value={alt.de ?? ""} onChange={(event) => patch({ alt: { ...alt, de: event.target.value } })} />
              </label>
              <label>
                {t("assets.title")}
                <input value={metadata.title ?? ""} onChange={(event) => patch({ title: event.target.value })} />
              </label>
              <label>
                Copyright
                <input value={metadata.copyright ?? ""} onChange={(event) => patch({ copyright: event.target.value })} />
              </label>
              <label>
                {t("assets.seo_description")}
                <input
                  value={metadata.seo_description ?? ""}
                  onChange={(event) => patch({ seo_description: event.target.value })}
                />
              </label>
            </div>
          )}

          {section === "bearbeiten" && isImage && (
            <div className="image-editor">
              <div className="image-editor-toolbar">
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, rotate: (editForm.rotate + 270) % 360 })}
                  aria-label={t("assets.rotate_left")}
                  title={t("assets.rotate_left")}
                >
                  <Icon name="rotate_left" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, rotate: (editForm.rotate + 90) % 360 })}
                  aria-label={t("assets.rotate_right")}
                  title={t("assets.rotate_right")}
                >
                  <Icon name="rotate_right" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, rotate: (editForm.rotate + 180) % 360 })}
                  aria-label={t("assets.rotate_180")}
                  title={t("assets.rotate_180")}
                >
                  <Icon name="rotate_180" />
                </button>
                <button
                  type="button"
                  disabled={editForm.rotate === 0}
                  onClick={() => setEditForm({ ...editForm, rotate: 0 })}
                  aria-label={t("assets.rotate_reset")}
                  title={t("assets.rotate_reset")}
                >
                  <Icon name="close" />
                </button>
              </div>
              <ImageEditStage
                assetId={assetId}
                label={asset?.filename ?? `ID ${assetId}`}
                rotate={editForm.rotate}
                crop={{ x: editForm.crop_x, y: editForm.crop_y, w: editForm.crop_w, h: editForm.crop_h }}
                onCrop={(c) => setEditForm((f) => ({ ...f, crop_x: c.x, crop_y: c.y, crop_w: c.w, crop_h: c.h }))}
              />
              <p className="hint">{t("assets.crop_hint_drag")}</p>
              <div className="crop-form">
                <label>
                  {t("assets.target_width")}
                  <input
                    type="number"
                    value={editForm.width}
                    onChange={(event) => setEditForm({ ...editForm, width: Number(event.target.value) })}
                  />
                </label>
                <label>
                  {t("assets.target_height")}
                  <input
                    type="number"
                    value={editForm.height}
                    onChange={(event) => setEditForm({ ...editForm, height: Number(event.target.value) })}
                  />
                </label>
                <button
                  type="button"
                  disabled={editForm.crop_w === 0}
                  onClick={() => setEditForm({ ...editForm, crop_x: 0, crop_y: 0, crop_w: 0, crop_h: 0 })}
                >
                  {t("assets.crop_reset")}
                </button>
                <p className="hint">
                  {t("assets.crop_hint")}
                </p>
              </div>
            </div>
          )}

          {(section === "eigenschaften" || section === "tags" || section === "notizen" || section === "abhaengigkeiten") && (
            <ElementExtras kind="asset" id={assetId} section={section} onPropertiesDirtyChange={onPropertiesDirtyChange} propertiesSaveRef={propertiesSaveRef} />
          )}
          {section === "versionen" && (
            <AssetVersionsPanel
              assetId={assetId}
              filename={asset.filename}
              isImage={isImage}
              isMedia={isMedia}
              onRestored={load}
            />
          )}
        </div>
            </div>
          <SettingsSidebar
          label={t("assets.download")}
          open={downloadOpen}
          onOpenChange={setDownloadOpen}
          footerButton={isImage ? (
            <button
              type="button"
              className="focus-dot-button rail-focus-button"
              aria-pressed={focusMode}
              title={t("assets.focus_toggle")}
              aria-label={t("assets.focus_toggle")}
              onClick={() => setFocusMode((v) => !v)}
            >
              <span className="focus-dot" />
            </button>
          ) : null}
          expandLabel={t("assets.download")}
          collapseLabel={t("assets.download")}
          sections={[{
            key: "download",
            label: t("assets.download"),
            icon: "download",
            content: (
              <div className="asset-download-panel">
          <h3>{t("assets.download_details")}</h3>
          {asset.width && asset.height && (
            <p className="asset-download-dims">
              <span>{t("assets.download_width")} {asset.width} px</span>
              <span>{t("assets.download_height")} {asset.height} px</span>
            </p>
          )}
          <h3>{t("assets.download")}</h3>
          <div className="asset-download-row">
            {downloadOptions.length > 0 && (
              <select
                value={downloadChoice}
                onChange={(event) => setDownloadChoice(event.target.value)}
                aria-label={t("assets.download")}
              >
                <option value="original">{t("assets.download_original")}</option>
                {downloadOptions.map((config) => (
                  <option key={config.name} value={config.name}>{config.name}</option>
                ))}
              </select>
            )}
            <a
              className="asset-download-icon"
              href={downloadChoice === "original" ? downloadHref("original") : downloadHref("config")}
              download
              title={t("assets.download_button")}
              aria-label={t("assets.download_button")}
            >
              download
            </a>
          </div>

          <h3>{t("assets.download_custom")}</h3>
          {isImage ? (
            <form
              className="asset-download-form"
              onSubmit={(event) => {
                event.preventDefault();
                window.open(downloadHref("custom"), "_self");
              }}
            >
              <div className="asset-download-grid">
                <label>
                  {t("assets.download_width")}
                  <input
                    type="number"
                    min={1}
                    max={8192}
                    placeholder={asset.width ? String(asset.width) : ""}
                    value={customWidth}
                    onChange={(event) => setCustomWidth(event.target.value)}
                  />
                </label>
                <label>
                  {t("assets.download_height")}
                  <input
                    type="number"
                    min={1}
                    max={8192}
                    placeholder={asset.height ? String(asset.height) : ""}
                    value={customHeight}
                    onChange={(event) => setCustomHeight(event.target.value)}
                  />
                </label>
                <label>
                  {t("assets.download_quality")}
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={customQuality}
                    onChange={(event) => setCustomQuality(event.target.value)}
                  />
                </label>
              </div>
              <label>
                {t("assets.download_mode")}
                <select value={customMode} onChange={(event) => setCustomMode(event.target.value)}>
                  <option value="fit">{t("assets.download_mode_fit")}</option>
                  <option value="focus">{t("assets.download_mode_focus")}</option>
                  <option value="stretch">{t("assets.download_mode_stretch")}</option>
                </select>
              </label>
              <label>
                {t("assets.download_format")}
                <select value={customFormat} onChange={(event) => setCustomFormat(event.target.value)}>
                  <option value="auto">Auto</option>
                  <option value="jpeg">JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WebP</option>
                  <option value="original">{t("thumbnails.format_original")}</option>
                </select>
              </label>
              <p className="hint">{t("assets.download_hint")}</p>
              <button type="submit" className="asset-download-submit">
                {t("assets.download_button")}
              </button>
            </form>
          ) : (
            <p className="hint">{asset.mime_type}</p>
          )}
              </div>
            ),
          }]}
          />
          </div>
        </div>
      </div>
    </EditorShell>
  );
}

function assetSections(isImage: boolean, t: (key: string) => string): SectionNavItem<Section>[] {
  return [
    { key: "vorschau", label: t("common.preview"), icon: "visibility" },
    { key: "metadaten", label: t("assets.metadata_tab"), icon: "tune" },
    ...(isImage ? [{ key: "bearbeiten" as const, label: t("assets.edit_image"), icon: "image" }] : []),
    { key: "versionen", label: "Versionen", icon: "history" },
    { key: "eigenschaften", label: t("extras.properties"), icon: "tune" },
    { key: "abhaengigkeiten", label: t("extras.dependencies"), icon: "account_tree" },
    { key: "notizen", label: t("extras.notes"), icon: "notes" },
    { key: "tags", label: t("extras.tags"), icon: "sell" },
  ];
}

// FolderView lists the direct children of a folder; a row click opens
// the asset or folder tab of that child.
function FolderView({ asset, videoPosterConfig }: { asset: Asset; videoPosterConfig: string | null }) {
  const t = useT();
  const openTab = useOpenTab();
  const [children, setChildren] = useState<Asset[]>([]);

  useEffect(() => {
    setChildren([]);
    void listAssetChildren(asset.id)
      .then(setChildren)
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [asset.id]);

  return (
    <div className="grid-tab asset-tab">
      <p className="hint">
        {asset.path} · {children.length} {t("assets.linked_objects")}
      </p>
      
      <table className="grid-table">
        <thead>
          <tr>
            <th />
            <th>{t("common.name")}</th>
            <th>{t("common.type")}</th>
            <th>{t("assets.size")}</th>
            <th>{t("common.modified")}</th>
          </tr>
        </thead>
        <tbody>
          {[...children]
            .sort((a, b) => {
              const af = a.type === "folder" ? 0 : 1;
              const bf = b.type === "folder" ? 0 : 1;
              if (af !== bf) return af - bf;
              return a.filename.localeCompare(b.filename);
            })
            .map((child) => (
            <tr key={child.id} onClick={() => openTab({ kind: "asset", title: child.path || child.filename, ref: child.id })}>
              <td className="grid-thumb">
                {child.type === "folder" ? (
                  <FolderPreview folderID={child.id} label={child.filename} videoPosterConfig={videoPosterConfig} />
                ) : child.type === "video" && videoPosterConfig ? (
                  <VideoAssetThumb assetID={child.id} configName={videoPosterConfig} label={child.filename} />
                ) : (
                  <AssetThumb src={thumbnailURL(child)} icon={child.type === "video" ? "movie" : child.type === "document" ? "description" : "image"} label={child.filename} />
                )}
              </td>
              <td>{child.filename}</td>
              <td>{child.type}</td>
              <td>{child.type === "folder" ? "" : formatSize(child.size_bytes)}</td>
              <td>{new Date(child.updated_at).toLocaleString()}</td>
            </tr>
          ))}
          {children.length === 0 && (
            <tr>
              <td colSpan={5} className="grid-empty">
                {t("assets.empty_folder_hint")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ImageEditStage shows the asset rotated (CSS) with a draggable
// crop rectangle drawn by mouse drag. The rectangle is reported
// in pixels of the ROTATED image, matching the server pipeline
// (rotate first, then crop). A full-image rectangle (crop 0)
// means "no crop".
function ImageEditStage({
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
function ImageEditCropBox({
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
