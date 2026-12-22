import { StudioButton } from "../../ui/StudioButton";
import { useCallback, useEffect, useMemo, useState } from "react";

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
import { uiConfirmDelete } from "../../ui/dialogs";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { UrlChip } from "../../ui/UrlChip";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { ReloadButton } from "../../ui/ReloadButton";

const STATUS_LABELS: Record<number, string> = {
  301: "301 – Moved Permanently",
  302: "302 – Found",
  303: "303 – See Other",
  307: "307 – Temporary Redirect",
  308: "308 – Permanent Redirect",
};

// A row of the grid: a stored redirect or the draft of a new one
// (negative id) that is created once source and target are filled.
type Row = Redirect & { draft?: boolean };

const DRAFT_ID = -1;

const emptyDraft = (): Row => ({
  id: DRAFT_ID,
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
  created_at: "",
  updated_at: "",
  draft: true,
});

const inputOf = (row: Row): RedirectInput => ({
  site_id: row.site_id,
  source: row.source,
  target: row.target,
  status_code: row.status_code,
  source_type: row.source_type,
  target_site_id: row.target_site_id,
  priority: row.priority,
  is_regex: row.is_regex,
  passthrough: row.passthrough,
  active: row.active,
  expires_at: row.expires_at,
});

const dateOf = (value: string | null) => (value ? value.slice(0, 10) : "");
const isoOf = (value: string) => (value === "" ? null : `${value}T00:00:00Z`);
const siteValue = (id: number | null) => (id === null ? "" : String(id));
const siteId = (value: unknown) => (value === "" || value === null || value === undefined ? null : Number(value));

/**
 * Weiterleitungen (Verwaltungsbereich): editierbare Tabelle — jede
 * Zelle wird direkt bearbeitet und sofort gespeichert, neue Einträge
 * entstehen als Entwurfszeile und werden angelegt, sobald Quelle und
 * Ziel gesetzt sind. Ziel als URL-Chip der Ziel-Site, Expertenmodus
 * mit allen Spalten, CSV-Export/Import und Bereinigung abgelaufener
 * Einträge.
 */
export function RedirectsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [rows, setRows] = useState<Redirect[]>([]);
  const [draft, setDraft] = useState<Row | null>(null);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  const [query, setQuery] = useState("");
  const [expert, setExpert] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focusRequest, setFocusRequest] = useState<{ rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    void listRedirects()
      .then(setRows)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
    void listSites()
      .then(setSites)
      .catch(() => setSites([]));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => row.source.toLowerCase().includes(needle) || row.target.toLowerCase().includes(needle));
  }, [rows, query]);

  const gridRows: Row[] = draft ? [draft, ...filtered] : filtered;

  const siteOptions = useMemo(
    () => [{ value: "", label: t("redirects.all_sites") }, ...sites.map((site) => ({ value: String(site.id), label: site.name || site.key }))],
    [sites, t],
  );

  const commit = async (row: Row, key: string, value: unknown) => {
    const patch: Partial<Row> = {};
    switch (key) {
      case "site_id": patch.site_id = siteId(value); break;
      case "target_site_id": patch.target_site_id = siteId(value); break;
      case "status_code": patch.status_code = Number(value); break;
      case "priority": patch.priority = Math.max(1, Number(value) || 1); break;
      case "expires_at": patch.expires_at = isoOf(String(value ?? "")); break;
      case "source_type": patch.source_type = value as Row["source_type"]; break;
      case "source": patch.source = String(value ?? "").trim(); break;
      case "target": patch.target = String(value ?? "").trim(); break;
      default: (patch as Record<string, unknown>)[key] = value;
    }
    const next: Row = { ...row, ...patch };
    if (row.draft) {
      if (!next.source || !next.target) {
        setDraft(next);
        return;
      }
      const created = await createRedirect(csrfToken ?? "", inputOf(next));
      setDraft(null);
      setRows((current) => [created, ...current]);
      useToastStore.getState().push(t("redirects.created"), "success");
      return;
    }
    if ((key === "source" || key === "target") && !next[key]) {
      throw new Error(t("redirects.required_fields"));
    }
    setRows((current) => current.map((candidate) => (candidate.id === row.id ? next : candidate)));
    try {
      const saved = await updateRedirect(csrfToken ?? "", row.id, inputOf(next));
      setRows((current) => current.map((candidate) => (candidate.id === row.id ? saved : candidate)));
    } catch (err) {
      setRows((current) => current.map((candidate) => (candidate.id === row.id ? row : candidate)));
      throw err;
    }
  };

  const addDraft = () => {
    if (!draft) setDraft(emptyDraft());
    setFocusRequest({ rowKey: String(DRAFT_ID), columnKey: "source", edit: true, nonce: Date.now() });
  };

  const removeRows = async (targets: Redirect[]) => {
    if (targets.length === 0) return;
    const message = targets.length === 1
      ? t("redirects.confirm_delete", { source: targets[0].source })
      : t("common.confirm_delete_many", { count: targets.length });
    if (!(await uiConfirmDelete(message))) return;
    let failed = 0;
    for (const row of targets) {
      try {
        await deleteRedirect(csrfToken ?? "", row.id);
      } catch (err) {
        failed += 1;
        pushErrorToast(messageOf(err));
      }
    }
    if (failed < targets.length) useToastStore.getState().push(t("redirects.deleted"), "success");
    setSelected(new Set());
    load();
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

  const importCsv = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const result = await importRedirects(csrfToken ?? "", await file.text());
        useToastStore.getState().push(t("redirects.imported", { imported: result.imported, skipped: result.skipped }), "success");
        load();
      } catch (err) {
        pushErrorToast(messageOf(err));
      }
    };
    input.click();
  };

  const allColumns: GridColumn<Row>[] = [
    {
      key: "source_type",
      header: t("redirects.type"),
      width: 110,
      type: "select",
      editable: true,
      options: [
        { value: "path", label: t("redirects.type_path") },
        { value: "uri", label: t("redirects.type_uri") },
        { value: "auto", label: t("redirects.type_auto") },
      ],
    },
    { key: "site_id", header: t("redirects.source_site"), width: 140, type: "select", editable: true, options: siteOptions, value: (row) => siteValue(row.site_id) },
    { key: "source", required: true, header: t("redirects.source"), width: 240, editable: true, mono: true, placeholder: "/alter-pfad" },
    { key: "target_site_id", header: t("redirects.target_site"), width: 140, type: "select", editable: true, options: siteOptions, value: (row) => siteValue(row.target_site_id) },
    {
      key: "target",
      header: t("redirects.target"),
      width: 260,
      editable: true,
      placeholder: "/neuer-pfad",
      render: (row) => {
        const editLabel = t("redirects.edit_title") + " · " + t("redirects.target") + " " + row.source;
        const domain = sites.find((site) => site.id === (row.target_site_id ?? row.site_id))?.domains[0] ?? "";
        return (
          <span className="redirect-target">
            <StudioButton
              icon="edit"
              variant="icon-button"
              aria-label={editLabel}
              title={editLabel}
              onClick={() => setFocusRequest({ rowKey: String(row.id), columnKey: "target", edit: true, nonce: Date.now() })}
            />
            {row.target ? <UrlChip target={row.target} domain={domain} /> : <span className="data-grid-placeholder">/neuer-pfad</span>}
          </span>
        );
      },
    },
    {
      key: "status_code",
      header: t("redirects.status"),
      width: 200,
      type: "select",
      editable: true,
      options: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
      value: (row) => String(row.status_code),
    },
    { key: "priority", header: t("redirects.priority"), width: 90, type: "number", editable: true, align: "end" },
    ...(expert
      ? ([
          { key: "is_regex", header: t("redirects.regex"), width: 80, type: "checkbox", editable: true, align: "center" },
          { key: "passthrough", header: t("redirects.passthrough"), width: 110, type: "checkbox", editable: true, align: "center" },
        ] as GridColumn<Row>[])
      : []),
    { key: "active", header: t("redirects.active"), width: 80, type: "checkbox", editable: true, align: "center" },
    { key: "expires_at", header: t("redirects.expires_at"), width: 140, type: "date", editable: true, value: (row) => dateOf(row.expires_at) },
  ];

  const selectedRows = rows.filter((row) => selected.has(String(row.id)));

  const profile = useColumnProfile("redirects", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      actions={
        <>
          <button type="button" className={expert ? "is-toggled" : undefined} aria-pressed={expert} onClick={() => setExpert((value) => !value)}>
            <Icon name="build" aria-hidden /> {t("redirects.mode_expert")}
          </button>
          <FooterMoreMenu
            label={t("classes.more")}
            items={[
              { label: t("redirects.csv_export"), icon: "download", onClick: () => void exportCsv() },
              { label: t("redirects.csv_import"), icon: "upload", onClick: importCsv },
              { label: t("redirects.cleanup"), icon: "auto_delete", onClick: () => void cleanup() },
            ]}
          />
        </>
      }
      search={
        <StudioSearchInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={t("redirects.search_placeholder")}
          aria-label={t("redirects.search_placeholder")}
          clearLabel={t("redirects.search_placeholder")}
        />
      }
      footerLabel={t("redirects.title")}
      footerInfo={
        <>
          <StudioButton icon="add" onClick={addDraft}>
            {t("redirects.new_simple")}
          </StudioButton>
          <ReloadButton onReload={load} />
          <span className="data-grid-status">{t("grid.edit_hint")}</span>
        </>
      }
      footerActions={
        <>
          {selectedRows.length > 0 && (
            <StudioButton icon="delete" variant="danger" onClick={() => void removeRows(selectedRows)}>
              {t("common.delete_selected", { count: selectedRows.length })}
            </StudioButton>
          )}
          <span className="data-grid-status">{t("common.entries_count", { count: filtered.length })}</span>
        </>
      }
    >
      <DataGrid
        ariaLabel={t("redirects.title")}
        rows={gridRows}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey={`redirects${expert ? "-expert" : ""}`}
        loading={loading}
        onCellCommit={commit}
        focusRequest={focusRequest}
        rowClassName={(row) => (row.draft ? "is-draft" : undefined)}
        selection={{ selected, onChange: setSelected }}
        empty={
          <div className="studio-empty">
            <Icon name="alt_route" aria-hidden />
            <strong>{t("redirects.none")}</strong>
            <StudioButton icon="add" variant="primary" onClick={addDraft}>
              {t("redirects.new_simple")}
            </StudioButton>
          </div>
        }
        rowActions={(row) =>
          row.draft ? (
            <StudioButton icon="close" variant="icon-button" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={() => setDraft(null)} />
          ) : (
            <StudioButton icon="delete" className="icon-button danger" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => void removeRows([row])} />
          )
        }
      />
    </AdminWorkspace>
  );
}
