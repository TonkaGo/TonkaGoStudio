import { useAuthStore } from "../../auth/authStore";
import { StudioSelect } from "../../ui/StudioSelect";
// Notes overview of the Communication area: the newest notes and
// events of all elements the user may view, filterable by type and
// text. A row opens the element on its notes panel.
import { useCallback, useEffect, useMemo, useState } from "react";

import { listNotesOverview, type ElementNoteEntry } from "../../../api/elements";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { Icon } from "../../ui/Icon";
import { ReloadButton } from "../../ui/ReloadButton";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { pushErrorToast } from "../../ui/toastStore";
import { useOpenTab } from "../../workspace/tabRoutes";

const NOTE_TYPES = ["content", "seo", "warning", "notice", "event", "task", "review"] as const;

const KIND_ICONS: Record<string, string> = { document: "description", asset: "image", object: "category" };

const TYPE_PILLS: Record<string, string> = {
  task: "is-primary",
  review: "is-warning",
  content: "is-primary",
  seo: "",
  warning: "is-warning",
  notice: "",
  event: "is-success",
};

/** Filters the overview by note type ("" = all) and free text. */
export function filterNotes(rows: ElementNoteEntry[], type: string, query: string): ElementNoteEntry[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (type && row.type !== type) return false;
    if (!needle) return true;
    return [row.title, row.description, row.path, row.username ?? ""].some((text) => text.toLowerCase().includes(needle));
  });
}

export function NotesOverviewTab() {
  const t = useT();
  const openTab = useOpenTab();
  const username = useAuthStore(s => s.user?.username);
  const [rows, setRows] = useState<ElementNoteEntry[]>([]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    void listNotesOverview()
      .then(setRows)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    if (type !== "mine") return filterNotes(rows, type, query);
    const mention = "@" + username?.toLowerCase();
    return filterNotes(rows, "", query).filter(row => username &&
      (row.title + " " + row.description).toLowerCase().split(/[\s,;:!?()[\]]+/).includes(mention));
  }, [rows, type, query, username]);

  const typeLabel = (value: string) => {
    const key = `notes.type_${value}`;
    const label = t(key);
    return label === key ? value : label;
  };

  const open = (row: ElementNoteEntry) =>
    openTab({ kind: row.element_kind, ref: row.element_id, title: row.path.split("/").filter(Boolean).pop() || row.path, panel: "notizen" });

  const allColumns: GridColumn<ElementNoteEntry>[] = [
    {
      key: "type",
      header: t("notes.type"),
      width: 120,
      value: (row) => typeLabel(row.type),
      render: (row) => <span className={`studio-pill ${TYPE_PILLS[row.type] ?? ""}`}>{typeLabel(row.type)}</span>,
    },
    { key: "title", required: true, header: t("notes.note_title"), width: 240 },
    {
      key: "description",
      header: t("notes.description"),
      width: 360,
      render: (row) => <span className="notes-overview-text" title={row.description}>{row.description}</span>,
    },
    {
      key: "path",
      header: t("notes.overview_element"),
      width: 280,
      render: (row) => (
        <button
          type="button"
          className="linklike notes-overview-element"
          title={row.path}
          onClick={(event) => {
            event.stopPropagation();
            open(row);
          }}
        >
          <Icon name={KIND_ICONS[row.element_kind] ?? "category"} aria-hidden />
          <span>{row.path}</span>
        </button>
      ),
    },
    { key: "username", header: t("notes.overview_author"), width: 140, value: (row) => row.username ?? "" },
    {
      key: "created_at",
      header: t("notes.overview_date"),
      width: 170,
      sortValue: (row) => row.created_at,
      render: (row) => new Date(row.created_at).toLocaleString(),
    },
  ];

  const profile = useColumnProfile("notes-overview", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: rows.length })}
      actions={
        <span className="page-head-field" title={t("notes.type")}>
          <Icon name="filter_list" aria-hidden />
          <StudioSelect ariaLabel={t("notes.type")} value={type} onChange={setType}
            options={[
              { value: "", label: t("notes.filter_all") },
              { value: "mine", label: t("notes.mine") },
              ...NOTE_TYPES.map((value) => ({ value: value, label: typeLabel(value) })),
            ]}
          />
        </span>
      }
      search={
        <StudioSearchInput
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          clearLabel={t("common.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      }
      footerLabel={t("notes.overview_title")}
      footerInfo={<ReloadButton onReload={load} />}
      footerActions={<span className="data-grid-status">{t("common.entries_count", { count: filtered.length })}</span>}
    >
      <DataGrid
        ariaLabel={t("notes.overview_title")}
        rows={filtered}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="notes-overview"
        loading={loading}
        onRowOpen={open}
        empty={
          <div className="studio-empty">
            <Icon name="sticky_note_2" aria-hidden />
            <strong>{t("notes.overview_none")}</strong>
          </div>
        }
      />
    </AdminWorkspace>
  );
}
