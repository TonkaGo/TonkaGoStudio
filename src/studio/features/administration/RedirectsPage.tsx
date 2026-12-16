import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "../../../api/client";
import { listSites, type DocumentSite } from "../../../api/documents";
import {
  cleanupRedirects,
  createRedirect,
  deleteRedirect,
  importRedirects,
  listRedirects,
  updateRedirect,
  type Redirect,
  type RedirectInput,
} from "../../../api/redirects";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { Icon } from "../../ui/Icon";
import { SiteSelect } from "../../ui/SiteSelect";
import { StudioCheckbox, StudioInput, StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect, type StudioSelectOption } from "../../ui/StudioSelect";
import { UrlChip } from "../../ui/UrlChip";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

const STATUS_CODES = [301, 302, 303, 307, 308];

type Draft = RedirectInput & { id: number | null };

const emptyDraft = (): Draft => ({
  id: null,
  site_id: null,
  source: "",
  target: "",
  status_code: 301,
  source_type: "path",
  target_site_id: null,
  priority: 1,
  is_regex: false,
  passthrough: false,
  active: true,
  expires_at: null,
});

const draftOf = (row: Redirect): Draft => ({ ...row, id: row.id });

const dateOf = (value: string | null) => (value ? value.slice(0, 10) : "");
const isoOf = (value: string) => (value === "" ? null : `${value}T00:00:00Z`);

const statusOption = (code: number): StudioSelectOption => ({ value: String(code), label: String(code) });

// RedirectRow renders one table row, view or edit (one row is edited
// at a time — like the translation table).
function RedirectRow({
  row,
  draft,
  expert,
  sites,
  busy,
  onEdit,
  onRemove,
  onChange,
  onSave,
  onDiscard,
}: {
  row: Redirect | null;
  draft: Draft | null;
  expert: boolean;
  sites: DocumentSite[];
  busy: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const t = useT();
  if (row === null && draft === null) return null;
  const view = draft === null ? (row as Redirect) : null;
  const isEditing = draft !== null;
  const value = <T,>(editing: T, current: T) => (isEditing ? editing : current);
  const domainForChip = view
    ? sites.find((site) => site.id === (view.target_site_id ?? view.site_id))?.domains[0] ?? ""
    : "";
  return (
    <tr className={draft?.id === null ? "redirects-row-new" : undefined}>
      <td>
        {isEditing ? (
          <StudioSelect
            value={draft.source_type}
            onChange={(next) => onChange({ ...draft, source_type: next as Draft["source_type"] })}
            options={[
              { value: "path", label: t("redirects.type_path") },
              { value: "uri", label: t("redirects.type_uri") },
            ]}
          />
        ) : (
          typeLabelOf(view!.source_type, t)
        )}
      </td>
      <td>
        {isEditing ? (
          <SiteSelect sites={sites} value={draft.site_id} onChange={(siteId) => onChange({ ...draft, site_id: siteId })} />
        ) : (
          siteNameOf(view!.site_id, sites)
        )}
      </td>
      <td>
        {isEditing ? (
          <StudioInput
            value={draft.source}
            placeholder="/alter-pfad"
            onChange={(event) => onChange({ ...draft, source: event.target.value })}
          />
        ) : (
          <code>{view!.source}</code>
        )}
      </td>
      <td>
        {isEditing ? (
          <SiteSelect
            sites={sites}
            value={draft.target_site_id}
            onChange={(siteId) => onChange({ ...draft, target_site_id: siteId })}
          />
        ) : (
          siteNameOf(view!.target_site_id, sites)
        )}
      </td>
      <td>
        {isEditing ? (
          <StudioInput
            value={draft.target}
            placeholder="/neuer-pfad"
            onChange={(event) => onChange({ ...draft, target: event.target.value })}
          />
        ) : (
          <UrlChip target={view!.target} domain={domainForChip} />
        )}
      </td>
      <td>
        {isEditing ? (
          <StudioSelect
            value={String(draft.status_code)}
            onChange={(next) => onChange({ ...draft, status_code: Number(next) })}
            options={STATUS_CODES.map(statusOption)}
          />
        ) : (
          statusLabelOf(view!.status_code)
        )}
      </td>
      <td>
        {isEditing ? (
          <StudioInput
            type="number"
            className="redirects-priority"
            value={draft.priority}
            min={1}
            onChange={(event) => onChange({ ...draft, priority: Number(event.target.value) || 1 })}
          />
        ) : (
          view!.priority
        )}
      </td>
      {expert && (
        <td>
          <StudioCheckbox
            checked={value(draft?.is_regex ?? false, view!.is_regex)}
            disabled={!isEditing}
            aria-label={t("redirects.regex")}
            onChange={(event) => { if (draft) onChange({ ...draft, is_regex: event.target.checked }); }}
          />
        </td>
      )}
      {expert && (
        <td>
          <StudioCheckbox
            checked={value(draft?.passthrough ?? false, view!.passthrough)}
            disabled={!isEditing}
            aria-label={t("redirects.passthrough")}
            onChange={(event) => { if (draft) onChange({ ...draft, passthrough: event.target.checked }); }}
          />
        </td>
      )}
      <td>
        <StudioCheckbox
          checked={value(draft?.active ?? false, view!.active)}
          disabled={!isEditing}
          aria-label={t("redirects.active")}
          onChange={(event) => { if (draft) onChange({ ...draft, active: event.target.checked }); }}
        />
      </td>
      <td>
        {isEditing ? (
          <StudioInput
            type="date"
            value={dateOf(draft.expires_at)}
            onChange={(event) => onChange({ ...draft, expires_at: isoOf(event.target.value) })}
          />
        ) : (
          view!.expires_at ? new Date(view!.expires_at).toLocaleDateString() : ""
        )}
      </td>
      <td>
        {isEditing ? (
          <div className="redirects-row-actions">
            <button type="button" className="primary" disabled={busy} onClick={onSave} aria-label={t("common.save")}>
              <Icon name="check" aria-hidden />
            </button>
            <button type="button" onClick={onDiscard} aria-label={t("common.cancel")}>
              <Icon name="close" aria-hidden />
            </button>
          </div>
        ) : (
          <div className="redirects-row-actions">
            <button type="button" className="icon-button" aria-label={t("common.edit")} onClick={onEdit}>
              <Icon name="edit" aria-hidden />
            </button>
            <button type="button" className="icon-button" aria-label={t("common.delete")} onClick={onRemove}>
              <Icon name="delete" aria-hidden />
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

function typeLabelOf(value: Redirect["source_type"], t: (key: string, params?: Record<string, string | number>) => string) {
  if (value === "uri") return t("redirects.type_uri");
  if (value === "auto") return t("redirects.type_auto");
  return t("redirects.type_path");
}

function siteNameOf(id: number | null, sites: DocumentSite[]) {
  if (id === null) return "";
  const site = sites.find((candidate) => candidate.id === id);
  return site ? site.name || site.key : String(id);
}

function statusLabelOf(code: number) {
  const labels: Record<number, string> = {
    301: "301 – Moved Permanently",
    302: "302 – Found",
    303: "303 – See Other",
    307: "307 – Temporary Redirect",
    308: "308 – Permanent Redirect",
  };
  return labels[code] ?? String(code);
}

/**
 * Weiterleitungen (Verwaltungsbereich): Tabelle wie die
 * Übersetzungstabelle — eine Zeile gleichzeitig editierbar, Ziel als
 * URL-Chip der Ziel-Site, Expertenmodus mit allen Spalten,
 * CSV-Export/Import und Bereinigung abgelaufener Einträge.
 */
export function RedirectsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [rows, setRows] = useState<Redirect[]>([]);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  const [query, setQuery] = useState("");
  const [expert, setExpert] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void listRedirects()
      .then(setRows)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listSites()
      .then(setSites)
      .catch(() => setSites([]));
  }, []);

  useEffect(load, [load]);

  const filtered = rows.filter((row) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return (
      row.source.toLowerCase().includes(needle) ||
      row.target.toLowerCase().includes(needle)
    );
  });

  const saveRow = async () => {
    if (!editing || busy) return;
    if (!editing.source.trim() || !editing.target.trim()) {
      pushErrorToast(t("redirects.required_fields"));
      return;
    }
    setBusy(true);
    try {
      const input: RedirectInput = { ...editing };
      input.expires_at = isoOf(dateOf(editing.expires_at ?? ""));
      if (editing.id === null) {
        await createRedirect(csrfToken ?? "", input);
        useToastStore.getState().push(t("redirects.created"), "success");
      } else {
        await updateRedirect(csrfToken ?? "", editing.id, input);
        useToastStore.getState().push(t("redirects.saved"), "success");
      }
      setEditing(null);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: Redirect) => {
    if (!(await uiConfirm(t("redirects.confirm_delete", { source: row.source })))) return;
    try {
      await deleteRedirect(csrfToken ?? "", row.id);
      useToastStore.getState().push(t("redirects.deleted"), "success");
      if (editing?.id === row.id) setEditing(null);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const cleanup = async () => {
    try {
      const removed = await cleanupRedirects(csrfToken ?? "");
      useToastStore.getState().push(t("redirects.cleaned", { count: removed }), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const exportCsv = async () => {
    try {
      const response = await apiFetch("/redirects/export");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "redirects.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importCsv = async (file: File) => {
    try {
      const csv = await file.text();
      const result = await importRedirects(csrfToken ?? "", csv);
      useToastStore
        .getState()
        .push(t("redirects.imported", { imported: result.imported, skipped: result.skipped }), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const rowProps = (row: Redirect | null, draft: Draft | null) => ({
    row,
    draft,
    expert,
    sites,
    busy,
    onEdit: () => row !== null && setEditing(draftOf(row)),
    onRemove: () => row !== null && void remove(row),
    onChange: (next: Draft) => setEditing(next),
    onSave: () => void saveRow(),
    onDiscard: () => setEditing(null),
  });

  const colCount = expert ? 12 : 10;

  return (
    <AdminWorkspace
      title={t("redirects.title")}
      actions={
        <>
          <button type="button" onClick={() => setEditing(emptyDraft())} disabled={editing !== null}>
            <Icon name="add" aria-hidden /> {t("redirects.new_simple")}
          </button>
          <button type="button" onClick={() => setExpert((value) => !value)}>
            <Icon name="build" aria-hidden /> {expert ? t("redirects.mode_simple") : t("redirects.mode_expert")}
          </button>
        </>
      }
      search={
        <StudioSearchInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={t("redirects.search_placeholder")}
          aria-label={t("redirects.search_placeholder")}
        />
      }
      footerInfo={
        <>
          <button type="button" className="linklike" onClick={() => void cleanup()}>
            {t("redirects.cleanup")}
          </button>
          <button type="button" className="linklike" onClick={() => void exportCsv()}>
            {t("redirects.csv_export")}
          </button>
          <label className="linklike redirects-import-label">
            {t("redirects.csv_import")}
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importCsv(file);
                event.target.value = "";
              }}
            />
          </label>
        </>
      }
      footerActions={<span className="redirects-count">{t("common.count", { count: rows.length })}</span>}
    >
      <table className="redirects-table">
        <thead>
          <tr>
            <th>{t("redirects.type")}</th>
            <th>{t("redirects.source_site")}</th>
            <th>{t("redirects.source")}</th>
            <th>{t("redirects.target_site")}</th>
            <th>{t("redirects.target")}</th>
            <th>{t("redirects.status")}</th>
            <th>{t("redirects.priority")}</th>
            {expert && <th>{t("redirects.regex")}</th>}
            {expert && <th>{t("redirects.passthrough")}</th>}
            <th>{t("redirects.active")}</th>
            <th>{t("redirects.expires_at")}</th>
            <th>{t("redirects.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {editing !== null && editing.id === null && (
            <RedirectRow {...rowProps(null, editing)} />
          )}
          {filtered.length === 0 && (editing === null || editing.id !== null) && (
            <tr>
              <td colSpan={colCount} className="tree-empty">
                {t("redirects.none")}
              </td>
            </tr>
          )}
          {filtered.map((row) => (
            <RedirectRow key={row.id} {...rowProps(row, editing?.id === row.id ? editing : null)} />
          ))}
        </tbody>
      </table>
    </AdminWorkspace>
  );
}
