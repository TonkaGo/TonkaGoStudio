// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { t, useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import {
  assetContentURL,
  deleteAsset,
  getAsset,
  listAssetChildren,
  listAssetVersions,
  updateAssetMetadata,
  type Asset,
  type AssetMetadata,
  type AssetVersionRow,
} from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { apiJson } from "../../../api/client";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { formatSize, thumbnailURL } from "./AssetGridTab";
import { ActionFooter } from "../../ui/ActionFooter";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { SettingsSidebar } from "../../ui/SettingsSidebar";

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

  const [asset, setAsset] = useState<Asset | null>(null);
  const [versions, setVersions] = useState<AssetVersionRow[]>([]);
  const [section, setSection] = useState<Section>("vorschau");
  // First video thumbnail config for video poster previews in the
  // children list; null when none exists.
  const [videoPosterConfig, setVideoPosterConfig] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ name: string }[]>("/video-thumbnails")
      .then((configs) => {
        if (!cancelled && configs.length > 0) {
          setVideoPosterConfig(configs[0].name);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  // Download panel (ReferenceCMS-style right rail): the named download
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
      return `/admin/api/v1/assets/${assetId}/thumb/${encodeURIComponent(downloadChoice)}`;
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
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editForm, setEditForm] = useState({ crop_x: 0, crop_y: 0, crop_w: 0, crop_h: 0, width: 0, height: 0 });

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
    setNotice(null);
    try {
      const updated = await updateAssetMetadata(csrfToken ?? "", assetId, metadata);
      setAsset(updated);
      setVersions(await listAssetVersions(assetId));
      setNotice(t("assets.meta_saved"));
      setDirty(activeKey, false);
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    setBusy(true);
   ;
    setNotice(null);
    try {
      await apiFetch(`/assets/${assetId}/edit`, {
        method: "POST",
        body: JSON.stringify(editForm),
      }, csrfToken ?? "");
      setNotice(t("assets.edit_saved_version"));
      setDirty(activeKey, false);
      setEditForm({ crop_x: 0, crop_y: 0, crop_w: 0, crop_h: 0, width: 0, height: 0 });
      load();
      setSection("vorschau");
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
   ;
    try {
      await deleteAsset(csrfToken ?? "", assetId);
      setDirty(activeKey, false);
      forceClose(activeKey);
    } catch (err) {
      pushErrorToast(messageOf(err));;
      setBusy(false);
    }
  };

  const alt = metadata.alt ?? {};
  const isImage = asset.type === "image";
  const isPDF = asset.mime_type === "application/pdf";
  const isMedia = asset.mime_type.startsWith("video/") || asset.mime_type.startsWith("audio/");

  return (
    <div className="asset-tab">
      <div className="studio-toast-host" data-studio-toast-host="active" aria-hidden />

      {notice && <p className="ok">{notice}</p>}
      {foreignHolder && <EditLockBanner holder={foreignHolder} onTakeover={takeover} />}
      <div className="asset-shell asset-shell-with-download">
        <div className="asset-main">
        <SectionSubnav
          items={assetSections(isImage, (key) => t(key as never, undefined as never))}
          activeKey={section}
          onSelect={setSection}
          ariaLabel={t("assets.sections")}
        />
        <div className="asset-content">
          {section === "vorschau" && (
            <div className="asset-preview">
              {isImage ? (
                <img src={assetContentURL(assetId)} alt={alt.de ?? asset.filename} />
              ) : isPDF ? (
                <iframe title={asset.filename} src={assetContentURL(assetId)} className="asset-pdf-preview" />
              ) : isMedia ? (
                <video controls src={assetContentURL(assetId)} />
              ) : (
                <p className="hint">{asset.mime_type}</p>
              )}
              <p className="hint">
                {asset.path} · {asset.size_bytes} Bytes
                {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
              </p>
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
              <div className="focus-picker">
                <FocusPicker assetId={assetId} focusX={metadata.focus_x ?? 50} focusY={metadata.focus_y ?? 50} onPick={(fx, fy) => patch({ focus_x: fx, focus_y: fy })} />
                <p className="hint">
                  {t("assets.focus_hint")} {Math.round(metadata.focus_x ?? 50)}% / {Math.round(metadata.focus_y ?? 50)}%
                </p>
              </div>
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
            <div className="asset-versions">
              <table>
                <thead>
                  <tr>
                    <th>{t("common.number")}</th>
                    <th>{t("common.kind")}</th>
                    <th>{t("assets.size")}</th>
                    <th>{t("common.created_at")}</th>
                  </tr>
                </thead>
                <tbody>
                  {versions.map((version) => (
                    <tr key={version.version}>
                      <td>{version.version}</td>
                      <td>{version.kind}</td>
                      <td>{version.size_bytes}</td>
                      <td>{new Date(version.created_at).toLocaleString("de-DE")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        </div>
        <SettingsSidebar
          label={t("assets.download")}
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
            <select
              value={downloadChoice}
              onChange={(event) => setDownloadChoice(event.target.value)}
              aria-label={t("assets.download")}
            >
              <option value="original">{t("assets.download_original")}</option>
              {downloadConfigs.map((config) => (
                <option key={config.name} value={config.name}>{config.name}</option>
              ))}
            </select>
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
        <ActionFooter label={t("assets.actions")} info={<>
            <strong title={asset.path}>{asset.path}</strong>
            {isDirty && <span>{t("common.unsaved")}</span>}
          </>}>
            {section === "metadaten" && (
              <>
                <button type="button" disabled={busy} onClick={() => void save()}>{t("common.save")}</button>
                <button type="button" disabled={busy} onClick={() => void remove()}>{t("common.delete")}</button>
              </>
            )}
            {section === "bearbeiten" && isImage && (
              <button type="button" disabled={busy} onClick={() => void saveEdit()}>{t("assets.save_new_version")}</button>
            )}
        </ActionFooter>
      </div>
    </div>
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

// FocusPicker renders the image with a click-set focus crosshair.
function FocusPicker({
  assetId,
  focusX,
  focusY,
  onPick,
}: {
  assetId: number;
  focusX: number;
  focusY: number;
  onPick: (x: number, y: number) => void;
}) {
  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    onPick(Math.max(0, Math.min(100, x)), Math.max(0, Math.min(100, y)));
  };

  return (
    <div className="focus-picker-stage" onClick={handleClick} role="img" aria-label={t("assets.set_focus")}>
      <img src={assetContentURL(assetId)} alt="" draggable={false} />
      <span className="focus-crosshair" style={{ left: `${focusX}%`, top: `${focusY}%` }} />
    </div>
  );
}
