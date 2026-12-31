// VersionHistoryPanel: one shared, editor-style version-history
// shell (timeline left, preview stage right) for documents, assets
// and objects. Each kind only supplies its loader, preview renderer
// and actions: documents render the full page snapshot in an iframe,
// assets preview the version's media plus a metadata diff against
// the current version, objects list every field of the snapshot
// with a diff against the current values.
import { StudioButton } from "../../ui/StudioButton";
import { useT, useI18nStore } from "../../i18n";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import {
  deleteDocumentVersion,
  getDocumentVersionData,
  listDocumentVersions,
  type DocumentEditableRow,
  publishDocumentVersion,
} from "../../../api/documents";
import {
  assetVersionContentURL,
  deleteAssetVersion,
  listAssetVersions,
  restoreAssetVersion,
  type AssetVersionRow,
} from "../../../api/assets";
import { deleteObjectVersion, getObjectVersionData } from "../../../api/endpoints";
import type { ClassField, Version } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { AssetThumb, AssetTypePlaceholder } from "../../ui/AssetThumb";
import { AssetErrorPlaceholder } from "../../ui/AssetErrorPlaceholder";
import { formatSize } from "../assets/assetDisplay";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { uiConfirm, uiConfirmDelete } from "../../ui/dialogs";
import { StudioSelect } from "../../ui/StudioSelect";
import { VersionCompareTable } from "./VersionCompareTable";
import { documentValues, objectValues } from "./versionDiff";

/** The other side of a comparison: a version, the open editor or none. */
type CompareTarget = number | "current" | null;

export interface VersionListItem {
  number: number;
  kind: string;
  kindLabel: string;
  createdAt: string;
  metaLabel?: string;
  restoredFrom?: number | null;
  note?: string | null;
  isLive: boolean;
  /** An uploaded file: kept by the cleanup, deleted only after a warning. */
  isOriginal?: boolean;
}

interface ShellProps {
  loadVersions: () => Promise<VersionListItem[]>;
  renderPreview: (item: VersionListItem, against: CompareTarget) => ReactNode;
  /** Offers "Compare with": the open editor state or nothing by default. */
  compare?: "current" | "none";
  renderActions?: (item: VersionListItem) => ReactNode;
  // onDelete removes one version on the server (save right needed).
  onDelete: (csrfToken: string, item: VersionListItem) => Promise<void>;
  busy?: boolean;
  emptyText: string;
  reloadKey?: unknown;
}

function VersionHistoryShell({ loadVersions, renderPreview, renderActions, compare, onDelete, busy, emptyText, reloadKey }: ShellProps) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [deleting, setDeleting] = useState(false);
  const language = useI18nStore((state) => state.language);
  const locale = language || undefined;
  const [versions, setVersions] = useState<VersionListItem[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [expandedNumber, setExpandedNumber] = useState<number | null>(null);
  const [target, setTarget] = useState("");

  useEffect(() => {
    let cancelled = false;
    void loadVersions()
      .then((history) => {
        if (cancelled) return;
        setVersions(history);
        setSelected((current) => (current !== null && history.some((v) => v.number === current) ? current : history[0]?.number ?? null));
        setExpandedNumber((current) => (current !== null && history.some((v) => v.number === current) ? current : history[0]?.number ?? null));
      })
      .catch((err) => {
        if (!cancelled) {
          pushErrorToast(messageOf(err));
        }
      });
    return () => {
      cancelled = true;
    };
    // loadVersions identity changes per render; reloadKey drives reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  const selectedItem = versions.find((v) => v.number === selected) ?? null;

  // A deleted or just selected version cannot be the other side.
  const other = versions.find((v) => String(v.number) === target && v.number !== selected)?.number ?? null;
  const against: CompareTarget = other ?? (compare === "current" ? "current" : null);

  // The newest version is the working state and the live one is online:
  // the server keeps both, so they have no delete button.
  const deletable = (item: VersionListItem) => !item.isLive && item.number !== versions[0]?.number;

  const remove = async (item: VersionListItem) => {
    const question = item.isOriginal
      ? uiConfirmDelete(t("assets.original_delete_confirm", { number: item.number }), t("assets.original_delete"))
      : uiConfirmDelete(t("versions.delete_confirm", { number: item.number }), t("versions.delete"));
    if (!(await question)) {
      return;
    }
    setDeleting(true);
    try {
      await onDelete(csrfToken ?? "", item);
      const index = versions.findIndex((version) => version.number === item.number);
      const rest = versions.filter((version) => version.number !== item.number);
      const next = rest[Math.min(index, rest.length - 1)]?.number ?? null;
      setVersions(rest);
      setSelected(next);
      setExpandedNumber(next);
      useToastStore.getState().push(t("versions.deleted", { number: item.number }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleHeaderClick = (item: VersionListItem) => {
    if (expandedNumber === item.number) {
      setExpandedNumber(null);
      return;
    }
    setExpandedNumber(item.number);
    setSelected(item.number);
  };

  return (
    <div className="document-versions">
      <h3>{t("documents.version_history")}</h3>
      {versions.length === 0 ? (
        <p className="hint">{emptyText}</p>
      ) : (
        <div className="document-versions-split">
          <div className="document-versions-timeline" role="list" aria-label={t("documents.version_history")}>
            {versions.map((version) => {
              const isSelected = version.number === selected;
              const isOpen = expandedNumber === version.number;
              return (
                <div
                  key={version.number}
                  role="listitem"
                  className={`document-version-item${version.isLive ? " is-live" : ""}${isSelected ? " is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="document-version-head"
                    aria-expanded={isOpen}
                    onClick={() => handleHeaderClick(version)}
                  >
                    <span className="document-version-dot" aria-hidden />
                    <span className="document-version-title">
                      {t("documents.version")} {version.number} · {new Date(version.createdAt).toLocaleString(locale)}
                    </span>
                    <Icon name={isOpen ? "expand_less" : "expand_more"} aria-hidden />
                  </button>
                  <div className="document-version-meta">
                    <span>{version.kindLabel}</span>
                    {version.isOriginal && (
                      <span className="document-version-original" title={t("assets.original_hint")}>
                        <Icon name="lock" aria-hidden /> {t("assets.original")}
                      </span>
                    )}
                    {version.isLive && <span className="document-version-live-badge">{t("documents.version_live")}</span>}
                    {version.metaLabel && <span>{version.metaLabel}</span>}
                    {version.restoredFrom != null && (
                      <span className="tree-hint">
                        <Icon name="undo" aria-hidden /> {version.restoredFrom}
                      </span>
                    )}
                  </div>
                  {isOpen && (
                    <div className="document-version-actions">
                      <span className="document-version-id">ID: {version.number}</span>
                      {renderActions?.(version)}
                      {deletable(version) && (
                        <button type="button" className="is-danger" disabled={busy || deleting} onClick={() => void remove(version)}>
                          <Icon name="delete" aria-hidden /> {t("common.delete")}
                        </button>
                      )}
                      {version.note && <p className="document-version-note">{version.note}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="document-version-stage">
            <div className="document-version-stage-head">
              <strong>{selectedItem ? `${t("documents.version")} ${selectedItem.number}` : "—"}</strong>
              {selectedItem?.metaLabel && <span className="hint">{selectedItem.metaLabel}</span>}
              {compare && selectedItem && (
                <div className="document-version-compare-select">
                  <span>{t("versions.compare_with")}</span>
                  <StudioSelect
                    ariaLabel={t("versions.compare_with")}
                    value={other === null ? "" : String(other)}
                    options={[
                      { value: "", label: t(compare === "current" ? "versions.current" : "versions.no_comparison") },
                      ...versions.filter((v) => v.number !== selected).map((v) => ({
                        value: String(v.number),
                        label: `${t("documents.version")} ${v.number} · ${new Date(v.createdAt).toLocaleDateString(locale)}`,
                      })),
                    ]}
                    onChange={setTarget}
                  />
                </div>
              )}
            </div>
            {selectedItem ? renderPreview(selectedItem, against) : <p className="hint">{t("documents.version_preview_loading")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

// --- documents -------------------------------------------------------

function DocumentVersionPreview({ documentId, number, title }: { documentId: number; number: number; title: string }) {
  const t = useT();
  const [previewURL, setPreviewURL] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPreviewURL("");
    setFailed(false);
    const url = `/admin/api/v1/documents/${documentId}/versions/${number}/preview`;
    void fetch(url, { credentials: "same-origin", headers: { Accept: "text/html" } })
      .then((response) => {
        const contentType = response.headers.get("Content-Type") ?? "";
        if (!response.ok || !contentType.includes("text/html")) {
          throw new Error(`preview ${response.status}`);
        }
        if (!cancelled) setPreviewURL(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, number]);

  if (failed) {
    return <p role="alert" className="document-version-error">{t("documents.version_preview_failed")}</p>;
  }
  if (!previewURL) {
    return <p className="hint">{t("documents.version_preview_loading")}</p>;
  }
  return (
    <iframe
      key={previewURL}
      className="document-version-frame"
      src={previewURL}
      title={title}
      onError={() => setFailed(true)}
    />
  );
}

// DocumentVersionCompare shows two versions of a page side by side and
// the changed contents below.
function DocumentVersionCompare({ documentId, before, after, title }: { documentId: number; before: number; after: number; title: string }) {
  const t = useT();
  const [loaded, setLoaded] = useState<{ key: string; before: DocumentEditableRow[]; after: DocumentEditableRow[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const key = `${documentId}:${before}:${after}`;

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void Promise.all([getDocumentVersionData(documentId, before), getDocumentVersionData(documentId, after)])
      .then(([left, right]) => {
        if (!cancelled) setLoaded({ key, before: left, after: right });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, before, after, key]);

  const left = useMemo(() => documentValues(loaded?.before ?? []), [loaded]);
  const right = useMemo(() => documentValues(loaded?.after ?? []), [loaded]);
  const label = (number: number) => `${t("documents.version")} ${number}`;
  return (
    <div className="document-version-scroll">
      <div className="document-version-pair">
        {[before, after].map((number) => (
          <section key={number} aria-label={label(number)}>
            <strong>{label(number)}</strong>
            <DocumentVersionPreview documentId={documentId} number={number} title={`${title} · ${label(number)}`} />
          </section>
        ))}
      </div>
      {failed ? (
        <p role="alert" className="document-version-error">{t("documents.version_preview_failed")}</p>
      ) : loaded?.key !== key ? (
        <p className="hint">{t("documents.version_preview_loading")}</p>
      ) : (
        <VersionCompareTable before={left} after={right} beforeLabel={label(before)} afterLabel={label(after)} />
      )}
    </div>
  );
}

export function DocumentVersionsPanel({
  documentId,
  title,
  onRestore,
  onPublished,
  documentBusy,
}: {
  documentId: number;
  title: string;
  onRestore: (version: number) => Promise<void>;
  onPublished: () => void;
  documentBusy: boolean;
}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish") : kind === "unpublish" ? t("documents.version_kind_unpublish") : t("documents.version_kind_save");

  const loadVersions = async (): Promise<VersionListItem[]> => {
    const history = await listDocumentVersions(documentId);
    const liveNumber = history.find((v) => v.kind === "publish")?.number ?? null;
    return history.map((v) => ({
      number: v.number,
      kind: v.kind,
      kindLabel: kindLabel(v.kind),
      createdAt: v.created_at,
      note: v.note,
      restoredFrom: v.restored_from,
      isLive: v.number === liveNumber,
    }));
  };

  const restore = async (item: VersionListItem) => {
    if (!(await uiConfirm(t("documents.restore_version_confirm", { number: item.number, kind: item.kind }), { title: t("common.restore"), confirmLabel: t("common.restore") }))) {
      return;
    }
    setBusy(true);
    try {
      await onRestore(item.number);
      setReloadKey((key) => key + 1);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const publishVersion = async (item: VersionListItem) => {
    if (!(await uiConfirm(t("documents.publish_version_confirm", { number: item.number }), { title: t("documents.publish"), confirmLabel: t("documents.publish") }))) {
      return;
    }
    setBusy(true);
    try {
      await publishDocumentVersion(csrfToken ?? "", documentId, item.number);
      onPublished();
      setReloadKey((key) => key + 1);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <VersionHistoryShell
      loadVersions={loadVersions}
      reloadKey={reloadKey}
      emptyText={t("documents.no_versions")}
      onDelete={(token, { number }) => deleteDocumentVersion(token, documentId, number)}
      busy={busy || documentBusy}
      compare="none"
      renderPreview={(item, against) =>
        typeof against === "number" ? (
          <DocumentVersionCompare
            documentId={documentId}
            before={Math.min(item.number, against)}
            after={Math.max(item.number, against)}
            title={title}
          />
        ) : (
          <DocumentVersionPreview documentId={documentId} number={item.number} title={title} />
        )}
      renderActions={(item) => (
        <>
          <StudioButton icon="publish" disabled={busy || documentBusy || item.isLive} onClick={() => void publishVersion(item)}>
            {t("documents.publish")}
          </StudioButton>
          <StudioButton icon="undo" disabled={busy || documentBusy} onClick={() => void restore(item)}>
            {t("common.restore")}
          </StudioButton>
        </>
      )}
    />
  );
}

// --- assets ----------------------------------------------------------

function AssetVersionPreview({
  assetId,
  filename,
  isImage,
  isMedia,
  row,
  current,
}: {
  assetId: number;
  filename: string;
  isImage: boolean;
  isMedia: boolean;
  row: AssetVersionRow;
  current: AssetVersionRow | null;
}) {
  const t = useT();
  const language = useI18nStore((state) => state.language);
  const locale = language || undefined;
  const [stageFailed, setStageFailed] = useState(false);
  const [stageLoaded, setStageLoaded] = useState(false);
  useEffect(() => {
    setStageFailed(false);
    setStageLoaded(false);
  }, [assetId, row.version]);

  const url = assetVersionContentURL(assetId, row.version);
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish")
      : kind === "edit" ? t("assets.version_kind_edit")
      : kind === "restore" ? t("assets.version_kind_restore")
      : kind === "replace" ? t("assets.version_kind_replace")
      : kind === "copy" ? t("assets.version_kind_copy")
      : kind === "upload" ? t("assets.version_kind_upload")
      : kind;

  const dimensions = (r: AssetVersionRow) => (r.width != null && r.height != null ? `${r.width} × ${r.height}` : "—");
  const shortChecksum = (checksum: string) => (checksum.length > 12 ? `${checksum.slice(0, 12)}…` : checksum);
  const diffRows: Array<[string, string, string]> = current
    ? [
        [t("documents.version"), String(row.version), String(current.version)],
        [t("common.kind"), kindLabel(row.kind), kindLabel(current.kind)],
        [t("common.created_at"), new Date(row.created_at).toLocaleString(locale), new Date(current.created_at).toLocaleString(locale)],
        [t("versions.size"), formatSize(row.size_bytes), formatSize(current.size_bytes)],
        [t("versions.dimensions"), dimensions(row), dimensions(current)],
        [t("versions.checksum"), shortChecksum(row.checksum), shortChecksum(current.checksum)],
      ]
    : [];

  return (
    <>
      {isImage && stageFailed ? (
        <div className="asset-version-stage-placeholder">
          <AssetErrorPlaceholder label={filename} large />
          <p className="hint">{filename}</p>
        </div>
      ) : isImage ? (
        <>
          {!stageLoaded && <AssetTypePlaceholder icon="image" label={filename} large loading />}
          <img
            className="asset-version-stage-image"
            src={url}
            alt={`${filename} ${t("documents.version")} ${row.version}`}
            style={stageLoaded ? undefined : { display: "none" }}
            onLoad={() => setStageLoaded(true)}
            onError={() => setStageFailed(true)}
          />
        </>
      ) : isMedia ? (
        <video className="asset-version-stage-video" controls preload="metadata" src={url} />
      ) : extension === "pdf" ? (
        <iframe className="asset-version-stage-frame" src={url} title={filename} />
      ) : (
        <div className="asset-version-stage-placeholder">
          <AssetThumb src={url} icon="description" label={filename} />
          <p className="hint">{filename}</p>
        </div>
      )}
      {current && (
        <table className="version-diff-table">
          <thead>
            <tr>
              <th>{t("versions.field")}</th>
              <th>{t("documents.version")} {row.version}</th>
              <th>{t("versions.current")}</th>
            </tr>
          </thead>
          <tbody>
            {diffRows.map(([label, mine, theirs]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className={mine !== theirs ? "is-changed" : undefined}>{mine}</td>
                <td>{theirs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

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
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [rows, setRows] = useState<AssetVersionRow[]>([]);

  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish")
      : kind === "edit" ? t("assets.version_kind_edit")
      : kind === "restore" ? t("assets.version_kind_restore")
      : kind === "replace" ? t("assets.version_kind_replace")
      : kind === "copy" ? t("assets.version_kind_copy")
      : kind === "upload" ? t("assets.version_kind_upload")
      : kind;

  const loadVersions = async (): Promise<VersionListItem[]> => {
    const history = await listAssetVersions(assetId);
    setRows(history);
    const liveNumber = history[0]?.version ?? null;
    return history.map((v) => ({
      number: v.version,
      kind: v.kind,
      kindLabel: kindLabel(v.kind),
      createdAt: v.created_at,
      metaLabel: formatSize(v.size_bytes),
      isLive: v.version === liveNumber,
      isOriginal: v.original,
    }));
  };

  const restore = async (item: VersionListItem) => {
    const title = item.isOriginal ? t("assets.original_restore") : t("assets.restore_version");
    if (!(await uiConfirm(t("assets.restore_version_confirm", { number: item.number }), { title, confirmLabel: t("common.restore") }))) {
      return;
    }
    setBusy(true);
    try {
      await restoreAssetVersion(csrfToken ?? "", assetId, item.number);
      useToastStore.getState().push(t("assets.version_restored"), "success");
      onRestored();
      setReloadKey((key) => key + 1);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const current = rows[0] ?? null;

  return (
    <VersionHistoryShell
      loadVersions={loadVersions}
      reloadKey={reloadKey}
      emptyText={t("assets.no_versions")}
      onDelete={(token, item) => deleteAssetVersion(token, assetId, item.number, item.isOriginal)}
      busy={busy}
      renderPreview={(item) => {
        const row = rows.find((r) => r.version === item.number);
        return row ? (
          <AssetVersionPreview assetId={assetId} filename={filename} isImage={isImage} isMedia={isMedia} row={row} current={current} />
        ) : (
          <p className="hint">{t("documents.version_preview_loading")}</p>
        );
      }}
      renderActions={(item) => (
        <StudioButton icon="undo" disabled={busy || item.isLive} onClick={() => void restore(item)}>
          {t("common.restore")}
        </StudioButton>
      )}
    />
  );
}

// --- objects ---------------------------------------------------------

function ObjectVersionPreview({
  objectId,
  number,
  against,
  fields,
  currentData,
}: {
  objectId: number;
  number: number;
  against: CompareTarget;
  fields: ClassField[];
  currentData: Record<string, unknown>;
}) {
  const t = useT();
  const other = typeof against === "number" ? against : null;
  const [loaded, setLoaded] = useState<{ key: string; mine: Record<string, unknown>; theirs: Record<string, unknown> | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const key = `${objectId}:${number}:${other ?? ""}`;

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void Promise.all([getObjectVersionData(objectId, number), other === null ? null : getObjectVersionData(objectId, other)])
      .then(([mine, theirs]) => {
        if (!cancelled) setLoaded({ key, mine, theirs });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [objectId, number, other, key]);

  const mine = useMemo(() => objectValues(loaded?.mine ?? {}, fields), [loaded, fields]);
  const theirs = useMemo(() => objectValues(loaded?.theirs ?? currentData, fields), [loaded, currentData, fields]);
  if (failed) {
    return <p role="alert" className="document-version-error">{t("documents.version_preview_failed")}</p>;
  }
  if (loaded?.key !== key) {
    return <p className="hint">{t("documents.version_preview_loading")}</p>;
  }
  const label = (value: number) => `${t("documents.version")} ${value}`;
  const older = other !== null && other < number;
  return (
    <div className="document-version-scroll">
      <VersionCompareTable
        before={older ? theirs : mine}
        after={older ? mine : theirs}
        beforeLabel={older ? label(other) : label(number)}
        afterLabel={older ? label(number) : other === null ? t("versions.current") : label(other)}
      />
    </div>
  );
}

export function ObjectVersionsPanel({
  objectId,
  versions,
  fields,
  currentData,
  onRestore,
  onDeleted,
  busy,
}: {
  objectId: number;
  versions: Version[];
  fields: ClassField[];
  currentData: Record<string, unknown>;
  onRestore: (version: Version) => void | Promise<void>;
  onDeleted: (number: number) => void;
  busy?: boolean;
}) {
  const t = useT();
  const liveNumber = versions.find((v) => v.kind === "publish")?.number ?? null;

  const kindLabel = (kind: string) =>
    kind === "publish" ? t("documents.version_kind_publish") : kind === "unpublish" ? t("documents.version_kind_unpublish") : t("documents.version_kind_save");

  const loadVersions = async (): Promise<VersionListItem[]> =>
    versions.map((v) => ({
      number: v.number,
      kind: v.kind,
      kindLabel: kindLabel(v.kind),
      createdAt: v.created_at,
      note: v.note,
      restoredFrom: v.restored_from,
      isLive: v.number === liveNumber,
    }));

  return (
    <VersionHistoryShell
      loadVersions={loadVersions}
      reloadKey={`${versions.length}:${versions[0]?.number ?? 0}`}
      emptyText={t("objects.no_versions")}
      onDelete={async (token, { number }) => {
        await deleteObjectVersion(token, objectId, number);
        onDeleted(number);
      }}
      busy={busy}
      compare="current"
      renderPreview={(item, against) => (
        <ObjectVersionPreview objectId={objectId} number={item.number} against={against} fields={fields} currentData={currentData} />
      )}
      renderActions={(item) => {
        const raw = versions.find((v) => v.number === item.number);
        return (
          <StudioButton icon="undo" disabled={busy} onClick={() => raw && void onRestore(raw)}>
            {t("common.restore")}
          </StudioButton>
        );
      }}
    />
  );
}
