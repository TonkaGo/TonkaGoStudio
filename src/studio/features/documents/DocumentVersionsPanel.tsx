// DocumentVersionsPanel: ReferenceCMS-style version history with a
// rendered preview of the selected snapshot. The timeline lists
// versions newest-first (published highlighted); selecting one
// renders its snapshot in the stage iframe (read-only, editmode
// off). Actions: publish this version directly, or restore it into
// the working draft. A missing/broken snapshot surfaces as an
// error in the stage instead of falling back to current content.
import { useT } from "../../i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  listDocumentVersions,
  publishDocumentVersion,
  type DocumentVersion,
} from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast } from "../../ui/toastStore";

interface Props {
  documentId: number;
  title: string;
  onRestore: (version: number) => Promise<void>;
  onPublished: () => void;
  documentBusy: boolean;
}

export function DocumentVersionsPanel({ documentId, title, onRestore, onPublished, documentBusy }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  // Accordion: at most one version card is expanded. Switching the
  // selection collapses the previously open card; clicking the open
  // card again collapses it (the preview stage keeps its content).
  const [expandedNumber, setExpandedNumber] = useState<number | null>(null);
  const [previewURL, setPreviewURL] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  const load = useCallback(async () => {
    try {
      const history = await listDocumentVersions(documentId);
      setVersions(history);
      setError(null);
      setSelected((current) => current ?? history[0]?.number ?? null);
      setExpandedNumber((current) => current ?? history[0]?.number ?? null);
    } catch (err) {
      setError(messageOf(err)); pushErrorToast(messageOf(err));
    }
  }, [documentId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The newest publish version is the live one (ReferenceCMS badge).
  const liveNumber = versions.find((version) => version.kind === "publish")?.number ?? null;

  // Validate the preview URL before pointing the iframe at it: an
  // HTTP error inside an iframe fires no reliable error event, so a
  // broken snapshot would otherwise show a blank stage (or whatever
  // error document the browser renders). Only a 2xx HTML response
  // becomes the iframe src; everything else surfaces as previewError.
  const selectVersion = useCallback(
    async (number: number) => {
      setSelected(number);
      setPreviewError(null);
      setPreviewLoading(true);
      setPreviewURL("");
      const url = `/admin/api/v1/documents/${documentId}/versions/${number}/preview`;
      try {
        const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "text/html" } });
        const contentType = response.headers.get("Content-Type") ?? "";
        if (!response.ok || !contentType.includes("text/html")) {
          throw new Error(`preview ${response.status}`);
        }
        setPreviewURL(url);
      } catch {
        setPreviewURL("");
        setPreviewError(t("documents.version_preview_failed"));
      } finally {
        setPreviewLoading(false);
      }
    },
    [documentId, t],
  );

  useEffect(() => {
    if (selected !== null && previewURL === "" && previewError === null && !previewLoading) {
      void selectVersion(selected);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const selectedVersion = versions.find((version) => version.number === selected) ?? null;

  const restore = async (version: DocumentVersion) => {
    if (!(await uiConfirm(t("documents.restore_version_confirm", { number: version.number, kind: version.kind }), { title: t("common.restore"), confirmLabel: t("common.restore") }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRestore(version.number);
      await load();
    } catch (err) {
      setError(messageOf(err)); pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const publishVersion = async (version: DocumentVersion) => {
    if (!(await uiConfirm(t("documents.publish_version_confirm", { number: version.number }), { title: t("documents.publish"), confirmLabel: t("documents.publish") }))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await publishDocumentVersion(csrfToken ?? "", documentId, version.number);
      onPublished();
      await load();
    } catch (err) {
      setError(messageOf(err)); pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish") : kind === "unpublish" ? t("documents.version_kind_unpublish") : t("documents.version_kind_save");

  // Header click: a different version becomes selected, expanded and
  // previewed; clicking the already-expanded version only collapses
  // its card (selection and preview stage stay untouched).
  const handleVersionHeaderClick = (version: DocumentVersion) => {
    if (expandedNumber === version.number) {
      setExpandedNumber(null);
      return;
    }
    setExpandedNumber(version.number);
    void selectVersion(version.number);
  };

  return (
    <div className="document-versions">
      <h3>{t("documents.version_history")}</h3>
      {error && <p role="alert">{error}</p>}
      {versions.length === 0 ? (
        <p className="hint">{t("documents.no_versions")}</p>
      ) : (
        <div className="document-versions-split">
          <div className="document-versions-timeline" role="list" aria-label={t("documents.version_history")}>
            {versions.map((version) => {
              const isLive = version.number === liveNumber;
              const isSelected = version.number === selected;
              const isOpen = expandedNumber === version.number;
              return (
                <div
                  key={version.number}
                  role="listitem"
                  className={`document-version-item${isLive ? " is-live" : ""}${isSelected ? " is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="document-version-head"
                    aria-expanded={isOpen}
                    onClick={() => handleVersionHeaderClick(version)}
                  >
                    <span className="document-version-dot" aria-hidden />
                    <span className="document-version-title">
                      {t("documents.version")} {version.number} · {new Date(version.created_at).toLocaleString("de-DE")}
                    </span>
                    <Icon name={isOpen ? "expand_less" : "expand_more"} aria-hidden />
                  </button>
                  <div className="document-version-meta">
                    <span>{kindLabel(version.kind)}</span>
                    {isLive && <span className="document-version-live-badge">{t("documents.version_live")}</span>}
                    {version.restored_from !== null && (
                      <span className="tree-hint">
                        <Icon name="undo" aria-hidden /> {version.restored_from}
                      </span>
                    )}
                  </div>
                  {isOpen && (
                    <div className="document-version-actions">
                      <span className="document-version-id">ID: {version.number}</span>
                      <button
                        type="button"
                        disabled={busy || documentBusy || isLive}
                        onClick={() => void publishVersion(version)}
                      >
                        <Icon name="publish" aria-hidden /> {t("documents.publish")}
                      </button>
                      <button
                        type="button"
                        disabled={busy || documentBusy}
                        onClick={() => void restore(version)}
                      >
                        <Icon name="undo" aria-hidden /> {t("common.restore")}
                      </button>
                      {version.note && <p className="document-version-note">{version.note}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="document-version-stage">
            <div className="document-version-stage-head">
              <strong>{selectedVersion ? `${t("documents.version")} ${selectedVersion.number}` : "—"}</strong>
              {previewLoading && <span className="hint">{t("documents.version_preview_loading")}</span>}
            </div>
            {previewError ? (
              <p role="alert" className="document-version-error">{previewError}</p>
            ) : previewURL ? (
              <iframe
                key={previewURL}
                ref={previewFrameRef}
                className="document-version-frame"
                src={previewURL}
                title={title}
                onLoad={() => setPreviewLoading(false)}
                onError={() => {
                  setPreviewLoading(false);
                  setPreviewError(t("documents.version_preview_failed"));
                }}
              />
            ) : (
              <p className="hint">{t("documents.version_preview_loading")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
