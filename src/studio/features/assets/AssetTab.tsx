// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { apiFetch } from "../../../api/client";
import {
  assetContentURL,
  getAsset,
  listAssetVersions,
  renameAsset,
  updateAssetMetadata,
  type Asset,
  type AssetMetadata,
  type AssetVersionRow,
} from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { assetAltText } from "../documents/iframeEditableHelpers";
import { useTabsStore } from "../../workspace/tabsStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabPanel } from "../../workspace/useTabPanel";
import { useTabTitle } from "../../workspace/useTabTitle";
import { messageOf } from "../../shared/messages";
import { deleteAssetWithForcePrompt } from "../../shared/deleteWithForce";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { apiJson } from "../../../api/client";
import { AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { ActionFooter } from "../../ui/ActionFooter";
import { ElementExtras } from "../../ElementExtras";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { SectionSubnav, } from "../../ui/SectionSubnav";
import { AssetVersionsPanel } from "./AssetVersionsPanel";
import { AssetMoreMenu } from "./AssetMoreMenu";
import { uiAlert, uiPrompt } from "../../ui/dialogs";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { SettingsSidebar, SidebarFact, SidebarGroup } from "../../ui/SettingsSidebar";
import { StudioField, StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { Icon } from "../../ui/Icon";
import { ZoomBar } from "../../ui/ZoomBar";
import { AssetMetadataPanel, cleanAssetMetadata } from "./AssetMetadataPanel";
import { assetSections, type Section } from "./assetSections";
import { AssetGridTab } from "./AssetGridTab";
import { AssetNotices } from "./assetLicense";
import { ImageEditor, type ImageEditOperation } from "./ImageEditor";
import { EditorShell } from "../../ui/EditorShell";
import { ReloadButton } from "../../ui/ReloadButton";
import { locateInTree as locateElement } from "../../tree/locate";

interface Props {
  assetId: number;
}


export function AssetTab({ assetId }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const userLanguage = useAuthStore((state) => state.user?.language);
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
  const locateInTree = () => locateElement("asset", assetId);

  const [asset, setAsset] = useState<Asset | null>(null);
  useTabTitle("asset", assetId, asset?.id === assetId ? asset.path : undefined);
  const [versions, setVersions] = useState<AssetVersionRow[]>([]);
  const [section, setSection] = useTabPanel<Section>("asset", assetId, "vorschau");
  useEffect(() => {
    if (asset && asset.type !== "image" && section === "bearbeiten") setSection("vorschau", { replace: true });
  }, [asset, section, setSection]);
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

  // Flächengröße messen (auch bei Resize). Die Fläche kommt per
  // Callback-Ref: wird sie neu gemountet (Abschnittswechsel, Neu laden),
  // beobachtet der Observer die neue statt der abgehängten alten (die
  // 0 × 0 meldet und den Zoom stilllegt).
  const [previewStageEl, setPreviewStageEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const stage = previewStageEl;
    if (!stage || !previewLoaded) return;
    // offset* (not client*): scrollbars that appear once the zoom
    // exceeds the stage must not shrink the 100 % base (the image
    // would jump on the first zoom step). −2 px for the image border.
    const measure = () => {
      if (!stage.isConnected) return;
      const w = Math.max(0, stage.offsetWidth - 2);
      const h = Math.max(0, stage.offsetHeight - 2);
      if (w === 0 || h === 0) return;
      setPreviewStage((current) => (current.w === w && current.h === h ? current : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [previewStageEl, previewLoaded]);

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
  const [editOp, setEditOp] = useState<ImageEditOperation | null>(null);
  const [editNonce, setEditNonce] = useState(0);
  useEffect(() => {
    if (editOp) setDirty(activeKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOp]);

  const load = () => Promise.all([
    getAsset(assetId)
      .then((loaded) => {
        setAsset(loaded);
        setMetadata((loaded.metadata as AssetMetadata) ?? {});
      })
      .catch((err) => pushErrorToast(messageOf(err))),
    listAssetVersions(assetId).then(setVersions).catch(() => undefined),
  ]);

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
    return <AssetGridTab key={asset.id} folder={asset} poster={videoPosterConfig} />;
  }

  const patch = (entry: Partial<AssetMetadata>) => {
    setMetadata((current) => ({ ...current, ...entry }));
    setDirty(activeKey, true);
  };

  // Focus point: lives directly on the preview image. The rail toggle
  // sets it (centre) or removes it; the change reaches the server with
  // the footer save, which re-renders the focus-aware thumbnails.
  const hasFocus = metadata.focus_x != null || metadata.focus_y != null;
  const focusX = metadata.focus_x ?? 50;
  const focusY = metadata.focus_y ?? 50;
  const clampPercent = (value: number) => Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
  const placeFocus = (host: HTMLElement, clientX: number, clientY: number) => {
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    patch({
      focus_x: clampPercent(((clientX - rect.left) / rect.width) * 100),
      focus_y: clampPercent(((clientY - rect.top) / rect.height) * 100),
    });
  };
  const toggleFocus = () => {
    if (hasFocus) {
      patch({ focus_x: undefined, focus_y: undefined });
      return;
    }
    patch({ focus_x: 50, focus_y: 50 });
    setSection("vorschau");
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
      // Custom rows without a name are drafts and are not stored.
      const payload = cleanAssetMetadata(metadata);
      const updated = await updateAssetMetadata(csrfToken ?? "", assetId, payload);
      setMetadata(payload);
      setAsset({ ...updated, duplicates: updated.duplicates ?? asset?.duplicates });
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
    if (!editOp) return;
    setBusy(true);
    try {
      await apiFetch(`/assets/${assetId}/edit`, {
        method: "POST",
        body: JSON.stringify(editOp),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("assets.edit_saved_version"), "success");
      setDirty(activeKey, false);
      setEditOp(null);
      setEditNonce((current) => current + 1);
      setReloadNonce((current) => current + 1);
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
            <ReloadButton
              label={t("assets.reload")}
              disabled={busy}
              dirty={isDirty}
              onReload={() => {
                setPreviewFailed(false);
                setPreviewLoaded(false);
                setReloadNonce((current) => current + 1);
                return load();
              }}
            />
            <AssetMoreMenu
              asset={asset}
              onRename={() => void renameViaMenu()}
              onDelete={() => void remove()}
              onChanged={() => load()}
            />
            <strong title={asset.path}>{asset.path}</strong>
            {asset.locked && <span className="studio-pill" title={t("assets.locked_hint")}><Icon name="lock" aria-hidden /> {t("tree.locked")}</span>}
            {isDirty && <span>{t("common.unsaved")}</span>}
          </>}>
            <StudioButton icon="save" disabled={busy || asset.locked} title={asset.locked ? t("assets.locked_hint") : undefined} onClick={() => void save()}>
              {t("common.save")}
            </StudioButton>
            {section === "bearbeiten" && isImage ? (
              <StudioButton icon="save" variant="primary" disabled={busy || !editOp || asset.locked} onClick={() => void saveEdit()}>
                {t("assets.edit_save_version")}
              </StudioButton>
            ) : (
              <StudioButton icon="publish" variant="primary" disabled={busy} onClick={() => void publishAsset()}>
                {t("documents.publish")}
              </StudioButton>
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
            kind="asset"
            elementId={assetId}
            path={asset.path}
            onJump={jumpToID}
            onLocate={locateInTree}
          />
        </div>
        <div id="asset-panel-content" className="asset-panel-content" role="tabpanel">
          <div className={`asset-edit-layout${downloadOpen ? "" : " asset-edit-layout-collapsed"}`}>
            <div className="asset-edit-main">
              <AssetNotices until={asset.metadata?.license_until} duplicates={asset.duplicates ?? []} />
        <div className="asset-content">
          {section === "vorschau" && (
            <div className="asset-preview-viewport">
              <div className="asset-preview">
              {isImage && previewFailed ? (
                <AssetErrorPlaceholder label={asset.filename} large />
              ) : isImage ? (
                // Bei 100 % passt das Bild komplett in die Vorschaufläche,
                // darüber skaliert der Zoom die Breite (scrollbar). Ist der
                // Fokuspunkt aktiv, liegt er direkt auf diesem Bild: Klick
                // setzt ihn, Ziehen verschiebt ihn, Pfeiltasten justieren.
                <div className="asset-zoom-stage" ref={setPreviewStageEl}>
                  {!previewLoaded && <AssetTypePlaceholder icon="image" label={asset.filename} large loading />}
                  <div
                    className={`asset-focus-host${hasFocus ? " is-focus-active" : ""}`}
                    onPointerDown={hasFocus ? (event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      placeFocus(event.currentTarget, event.clientX, event.clientY);
                    } : undefined}
                    onPointerMove={hasFocus ? (event) => {
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        placeFocus(event.currentTarget, event.clientX, event.clientY);
                      }
                    } : undefined}
                  >
                    <img
                      key={reloadNonce}
                      ref={previewMediaRef}
                      src={`${assetContentURL(assetId)}?v=${encodeURIComponent(asset.checksum)}`}
                      alt={assetAltText(metadata, userLanguage ? [userLanguage] : []) || asset.filename}
                      draggable={false}
                      style={previewStyle(previewLoaded)}
                      onLoad={(event) => measurePreviewMedia(event.currentTarget)}
                      onError={() => setPreviewFailed(true)}
                    />
                    {hasFocus && previewLoaded && (
                      <span
                        className="focus-crosshair"
                        role="slider"
                        tabIndex={0}
                        aria-label={t("assets.focus_toggle")}
                        aria-valuetext={`${Math.round(focusX)} % / ${Math.round(focusY)} %`}
                        aria-valuenow={Math.round(focusX)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{ left: `${focusX}%`, top: `${focusY}%` }}
                        onKeyDown={(event) => {
                          const step = event.shiftKey ? 5 : 1;
                          const moves: Record<string, [number, number]> = {
                            ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
                          };
                          const move = moves[event.key];
                          if (!move) return;
                          event.preventDefault();
                          patch({ focus_x: clampPercent(focusX + move[0]), focus_y: clampPercent(focusY + move[1]) });
                        }}
                      />
                    )}
                  </div>
                </div>
              ) : isPDF ? (
                <iframe title={asset.filename} src={assetContentURL(assetId)} className="asset-pdf-preview" />
              ) : isMedia ? (
                <div className="asset-zoom-stage" ref={setPreviewStageEl}>
                  {!previewLoaded && <AssetTypePlaceholder icon="movie" label={asset.filename} large loading />}
                  <video
                    key={reloadNonce}
                    ref={previewMediaRef}
                    controls
                    preload="metadata"
                    src={`${assetContentURL(assetId)}?v=${encodeURIComponent(asset.checksum)}`}
                    style={previewStyle(previewLoaded)}
                    onLoadedMetadata={(event) => measurePreviewMedia(event.currentTarget)}
                  />
                </div>
              ) : (
                <p className="hint">{asset.mime_type}</p>
              )}
              {isImage && hasFocus && previewLoaded && (
                <div className="asset-focus-hint"><span className="focus-dot" aria-hidden="true" /> {t("assets.focus_drag_hint")}</div>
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
            <AssetMetadataPanel asset={asset} metadata={metadata} onPatch={patch} />
          )}

          {section === "bearbeiten" && isImage && (
            <ImageEditor
              key={`${assetId}:${editNonce}`}
              assetId={assetId}
              version={asset.checksum}
              label={asset?.filename ?? `ID ${assetId}`}
              busy={busy || asset.locked}
              onChange={setEditOp}
              onSave={() => void saveEdit()}
              onReplaced={(message) => {
                useToastStore.getState().push(message, "success");
                setDirty(activeKey, false);
                setEditOp(null);
                setEditNonce((current) => current + 1);
                setReloadNonce((current) => current + 1);
                load();
              }}
            />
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
              aria-pressed={hasFocus}
              title={hasFocus ? t("assets.focus_remove") : t("assets.focus_toggle")}
              aria-label={hasFocus ? t("assets.focus_remove") : t("assets.focus_toggle")}
              onClick={toggleFocus}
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
                {asset.width && asset.height && (
                  <SidebarGroup title={t("assets.download_details")} icon="straighten">
                    <SidebarFact label={t("assets.download_width")}>{asset.width} px</SidebarFact>
                    <SidebarFact label={t("assets.download_height")}>{asset.height} px</SidebarFact>
                  </SidebarGroup>
                )}
                <SidebarGroup title={t("assets.download_quick")} icon="download">
                  <div className="asset-download-row">
                    {downloadOptions.length > 0 && (
                      <StudioSelect
                        value={downloadChoice}
                        ariaLabel={t("assets.download")}
                        options={[
                          { value: "original", label: t("assets.download_original") },
                          ...downloadOptions.map((config) => ({ value: config.name, label: config.name })),
                        ]}
                        onChange={setDownloadChoice}
                      />
                    )}
                    <a
                      className="button primary asset-download-button"
                      href={downloadChoice === "original" ? downloadHref("original") : downloadHref("config")}
                      download
                      title={t("assets.download_button")}
                      aria-label={t("assets.download_button")}
                    >
                      <Icon name="download" aria-hidden />
                    </a>
                  </div>
                </SidebarGroup>
                <SidebarGroup title={t("assets.download_custom")} icon="tune">
                  {isImage ? (
                    <form
                      className="asset-download-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        window.open(downloadHref("custom"), "_self");
                      }}
                    >
                      <div className="sidebar-grid">
                        <StudioField label={t("assets.download_width")}>
                          <StudioInput type="number" min={1} max={8192} placeholder={asset.width ? String(asset.width) : ""} value={customWidth} onChange={(event) => setCustomWidth(event.target.value)} />
                        </StudioField>
                        <StudioField label={t("assets.download_height")}>
                          <StudioInput type="number" min={1} max={8192} placeholder={asset.height ? String(asset.height) : ""} value={customHeight} onChange={(event) => setCustomHeight(event.target.value)} />
                        </StudioField>
                        <StudioField label={t("assets.download_quality")}>
                          <StudioInput type="number" min={1} max={100} value={customQuality} onChange={(event) => setCustomQuality(event.target.value)} />
                        </StudioField>
                        <StudioField label={t("assets.download_format")}>
                          <StudioSelect
                            value={customFormat}
                            ariaLabel={t("assets.download_format")}
                            options={[
                              { value: "auto", label: "Auto" },
                              { value: "jpeg", label: "JPEG" },
                              { value: "png", label: "PNG" },
                              { value: "webp", label: "WebP" },
                              { value: "original", label: t("thumbnails.format_original") },
                            ]}
                            onChange={setCustomFormat}
                          />
                        </StudioField>
                      </div>
                      <StudioField label={t("assets.download_mode")}>
                        <StudioSelect
                          value={customMode}
                          ariaLabel={t("assets.download_mode")}
                          options={[
                            { value: "fit", label: t("assets.download_mode_fit") },
                            { value: "focus", label: t("assets.download_mode_focus") },
                            { value: "stretch", label: t("assets.download_mode_stretch") },
                          ]}
                          onChange={setCustomMode}
                        />
                      </StudioField>
                      <p className="hint">{t("assets.download_hint")}</p>
                      <button type="submit" className="asset-download-submit">
                        <Icon name="download" aria-hidden /> {t("assets.download_button")}
                      </button>
                    </form>
                  ) : (
                    <p className="hint">{asset.mime_type}</p>
                  )}
                </SidebarGroup>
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
