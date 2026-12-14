import { useEffect, useState } from "react";

import {
  assetVersionContentURL,
  listAssetVersions,
  restoreAssetVersion,
  type AssetVersionRow,
} from "../../../api/assets";
import { useT } from "../../i18n";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { AssetThumb, AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { formatSize } from "./AssetGridTab";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { uiConfirm } from "../../ui/dialogs";

/**
 * Asset version history, built like the document versions panel:
 * newest-first timeline on the left (one card expanded at a
 * time), the selected version's image preview in the stage on
 * the right (instead of a page iframe). Restoring writes the
 * version back as a NEW current version (history stays intact).
 */
export function AssetVersionsPanel({
  assetId,
  filename,
  isImage,
  isMedia,
  onRestored,
}: {
  assetId: number;
  filename: string;
  isImage: boolean;
  isMedia: boolean;
  onRestored: () => void;
}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [versions, setVersions] = useState<AssetVersionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [stageFailed, setStageFailed] = useState(false);
  const [stageLoaded, setStageLoaded] = useState(false);
  useEffect(() => {
    setStageFailed(false);
    setStageLoaded(false);
  }, [assetId, selected]);
  const [expandedNumber, setExpandedNumber] = useState<number | null>(null);

  const load = () => {
    void listAssetVersions(assetId)
      .then((history) => {
        setVersions(history);
        setError(null);
        setSelected((current) => current ?? history[0]?.version ?? null);
        setExpandedNumber((current) => current ?? history[0]?.version ?? null);
      })
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(load, [assetId]);

  // The newest version is the live one (assets have no publish
  // flag — every saved version is current immediately).
  const liveNumber = versions[0]?.version ?? null;
  const selectedVersion = versions.find((version) => version.version === selected) ?? null;

  const handleHeaderClick = (version: AssetVersionRow) => {
    if (expandedNumber === version.version) {
      setExpandedNumber(null);
      return;
    }
    setExpandedNumber(version.version);
    setSelected(version.version);
  };

  const restore = async (version: AssetVersionRow) => {
    if (!(await uiConfirm(t("assets.restore_version_confirm", { number: version.version }), { title: t("assets.restore_version"), confirmLabel: t("common.restore") }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await restoreAssetVersion(csrfToken ?? "", assetId, version.version);
      useToastStore.getState().push(t("assets.version_restored"), "success");
      onRestored();
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish")
      : kind === "edit" ? t("assets.version_kind_edit")
      : kind === "restore" ? t("assets.version_kind_restore")
      : kind === "replace" ? t("assets.version_kind_replace")
      : kind === "copy" ? t("assets.version_kind_copy")
      : kind === "upload" ? t("assets.version_kind_upload")
      : kind;

  return (
    <div className="document-versions asset-versions-panel">
      <h3>{t("documents.version_history")}</h3>
      {error && <p role="alert">{error}</p>}
      {versions.length === 0 ? (
        <p className="hint">{t("assets.no_versions")}</p>
      ) : (
        <div className="document-versions-split">
          <div className="document-versions-timeline" role="list" aria-label={t("documents.version_history")}>
            {versions.map((version) => {
              const isLive = version.version === liveNumber;
              const isSelected = version.version === selected;
              const isOpen = expandedNumber === version.version;
              return (
                <div
                  key={version.version}
                  role="listitem"
                  className={`document-version-item${isLive ? " is-live" : ""}${isSelected ? " is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="document-version-head"
                    aria-expanded={isOpen}
                    onClick={() => handleHeaderClick(version)}
                  >
                    <span className="document-version-dot" aria-hidden />
                    <span className="document-version-title">
                      {t("documents.version")} {version.version} · {new Date(version.created_at).toLocaleString("de-DE")}
                    </span>
                    <Icon name={isOpen ? "expand_less" : "expand_more"} aria-hidden />
                  </button>
                  <div className="document-version-meta">
                    <span>{kindLabel(version.kind)}</span>
                    {isLive && <span className="document-version-live-badge">{t("documents.version_live")}</span>}
                    <span>{formatSize(version.size_bytes)}</span>
                  </div>
                  {isOpen && (
                    <div className="document-version-actions">
                      <span className="document-version-id">ID: {version.version}</span>
                      <button
                        type="button"
                        disabled={busy || isLive}
                        onClick={() => void restore(version)}
                      >
                        <Icon name="undo" aria-hidden /> {t("common.restore")}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="document-version-stage">
            <div className="document-version-stage-head">
              <strong>{selectedVersion ? `${t("documents.version")} ${selectedVersion.version}` : "—"}</strong>
              {selectedVersion && <span className="hint">{formatSize(selectedVersion.size_bytes)}</span>}
            </div>
            {selectedVersion ? (
              isImage && stageFailed ? (
                <div className="asset-version-stage-placeholder">
                  <AssetErrorPlaceholder label={filename} large />
                  <p className="hint">{filename}</p>
                </div>
              ) : isImage ? (
                <>
                  {!stageLoaded && <AssetTypePlaceholder icon="image" label={filename} large loading />}
                  <img
                    className="asset-version-stage-image"
                    src={assetVersionContentURL(assetId, selectedVersion.version)}
                    alt={`${filename} ${t("documents.version")} ${selectedVersion.version}`}
                    style={stageLoaded ? undefined : { display: "none" }}
                    onLoad={() => setStageLoaded(true)}
                    onError={() => setStageFailed(true)}
                  />
                </>
              ) : (
                <div className="asset-version-stage-placeholder">
                  <AssetThumb
                    src={assetVersionContentURL(assetId, selectedVersion.version)}
                    icon={isMedia ? "movie" : "description"}
                    label={filename}
                  />
                  <p className="hint">{filename}</p>
                </div>
              )
            ) : (
              <p className="hint">{t("documents.version_preview_loading")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
