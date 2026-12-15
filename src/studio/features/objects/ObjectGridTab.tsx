// Object grid tab (editor-style): table of objects with class
// selection, search, sortable columns (identity, timestamps and class
// fields), dynamic columns from the class definition with per-user
// column selection, pagination, row selection and batch actions
// (CSV export, delete). A row click opens the object tab.
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { deleteObject, getObject, listClasses, objectGrid, type ObjectGridRow } from "../../../api/endpoints";
import { apiFetch } from "../../../api/client";
import type { Class, ClassField } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { deleteSequential, failureSummary } from "../../shared/gridBatch";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { Modal } from "../../ui/Modal";

// gridColumns picks the dynamic columns of a class definition: text,
// date, select and relation-ish fields render well in a table; blocks
// and structured fields are skipped.
const GRID_FIELD_TYPES = new Set(["input", "textarea", "wysiwyg", "date", "select", "asset", "image", "checkbox", "number"]);

interface GridColumn {
  key: string;
  label: string;
  type: string;
}

// valueOf extracts the display value of one field from the row data:
// localized values carry language keys, so pick the default language
// or the first entry.
function valueOf(data: Record<string, unknown>, field: string): string {
  let value = data[field];
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const localized = value as Record<string, unknown>;
    value = localized.de ?? Object.values(localized)[0];
  }
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "boolean") {
    return value ? "✓" : "—";
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join(", ");
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

export function ObjectGridTab({ folderId: folderIdProp, embedded = false }: { folderId?: number; embedded?: boolean } = {}) {
  const t = useT();
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [classes, setClasses] = useState<Class[]>([]);
  const [classKey, setClassKey] = useState("");
  const [rows, setRows] = useState<ObjectGridRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("");

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [showColumns, setShowColumns] = useState(false);
  // folderId scopes the listing to one folder's subtree. Embedded
  // in the object tab it comes from the prop; standalone it comes
  // from the workspace tab ref (/admin/objects-grid/<folderId>).
  // 0 lists the whole tree.
  const tabFolderId = useTabsStore((state) => {
    const tab = state.tabs.find((candidate) => candidate.key === state.activeKey);
    return tab?.kind === "object-grid" ? Number(tab.ref) || 0 : 0;
  });
  const folderId = folderIdProp ?? tabFolderId;
  const [folderPath, setFolderPath] = useState<string | null>(null);

  // selectedColumns is the per-user column choice (persisted per class
  // in localStorage, editor-style grid configuration).
  const [selectedColumnKeys, setSelectedColumnKeys] = useState<string[]>([]);

  useEffect(() => {
    if (!classKey) {
      setSelectedColumnKeys([]);
      return;
    }
    try {
      const stored = window.localStorage.getItem(`tonkago:grid:object:${classKey}:columns`);
      if (stored) {
        setSelectedColumnKeys(JSON.parse(stored) as string[]);
        return;
      }
    } catch {
      // Ignore corrupt entries.
    }
    setSelectedColumnKeys([]);
  }, [classKey]);

  const persistColumns = (keys: string[]) => {
    setSelectedColumnKeys(keys);
    try {
      if (classKey) {
        window.localStorage.setItem(`tonkago:grid:object:${classKey}:columns`, JSON.stringify(keys));
      }
    } catch {
      // Storage unavailable — the choice just does not persist.
    }
  };

  useEffect(() => {
    void listClasses()
      .then((rows_) => {
        const sorted = [...rows_].sort((a, b) => a.name.localeCompare(b.name));
        setClasses(sorted);
      })
      .catch(() => setClasses([]));
  }, []);

  // The folder scope line names the resolved folder path.
  useEffect(() => {
    if (folderId <= 0) {
      setFolderPath(null);
      return;
    }
    let active = true;
    void getObject(folderId)
      .then((detail) => {
        if (active) setFolderPath(detail.object.path);
      })
      .catch(() => {
        if (active) setFolderPath(null);
      });
    return () => {
      active = false;
    };
  }, [folderId]);

  // columns are the dynamic columns of the selected class (the first
  // six are the default selection).
  const columns = useMemo<GridColumn[]>(() => {
    if (!classKey) {
      return [];
    }
    const definition = classes.find((row) => (row.key || row.name) === classKey)?.definition;
    if (!definition?.fields) {
      return [];
    }
    return definition.fields
      .filter((field: ClassField) => GRID_FIELD_TYPES.has(field.type))
      .slice(0, 6)
      .map((field: ClassField) => ({
        key: field.name,
        label: field.name.replace(/_/g, " "),
        type: field.type,
      }));
  }, [classes, classKey]);

  // visibleColumns applies the per-user column selection.
  const visibleColumns = useMemo<GridColumn[]>(() => {
    if (selectedColumnKeys.length === 0) {
      return columns;
    }
    const wanted = new Set(selectedColumnKeys);
    const filtered = columns.filter((column) => wanted.has(column.key));
    // Keep the grid sane: fall back to the default when the persisted
    // selection no longer matches the class definition.
    return filtered.length > 0 ? filtered : columns;
  }, [columns, selectedColumnKeys]);

  const load = useCallback(async () => {
    try {
      const result = await objectGrid({
        class: classKey || undefined,
        q: query.trim() || undefined,
        order: order || undefined,
        page,
        per_page: 25,
        parent: folderId > 0 ? folderId : undefined,
      });
      setRows(result.items);
      setTotal(result.total);
      setPages(Math.max(result.pages, 1));
      setPage(result.page);
      setSelected(new Set());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, [classKey, query, order, page, folderId]);

  useEffect(() => {
    void load();
  }, [load]);

  // toggleSort sorts by a column: identity/timestamp columns directly,
  // dynamic columns via their field name.
  const toggleSort = (column: string) => {
    if (order === `${column} asc`) {
      setOrder(`${column} desc`);
    } else {
      setOrder(`${column} asc`);
    }
  };

  const sortIndicator = (column: string) => {
    const active = order === `${column} asc` || order === `${column} desc`;
    const ascending = order.endsWith("asc");
    const label = !active ? "Nicht sortiert" : ascending ? "Aufsteigend" : "Absteigend";
    return <span role="img" aria-label={label}><Icon name={!active ? "unfold_more" : ascending ? "arrow_upward" : "arrow_downward"} aria-hidden /></span>;
  };

  // toggleRow flips one row's selection.
  const toggleRow = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(rows.map((row) => row.id)));
    }
  };

  const toggleColumn = (key: string) => {
    if (selectedColumnKeys.includes(key)) {
      persistColumns(selectedColumnKeys.filter((candidate) => candidate !== key));
    } else {
      persistColumns([...selectedColumnKeys, key]);
    }
  };

  // batchDelete removes the selected objects sequentially.
  const batchDelete = async () => {
    if (selected.size === 0) {
      return;
    }
    if (!(await uiConfirm(t("objects.batch_delete_confirm", { count: selected.size }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBatchBusy(true);
    const ids = [...selected];
    const progress = await deleteSequential(ids, (id) => deleteObject(csrfToken ?? "", id), (current) => {
      setBatchProgress(`${current.done}/${current.total}`);
    });
    setBatchBusy(false);
    setBatchProgress(null);
    if (progress.failures.length > 0) {
      pushErrorToast(t("common.batch_failures", { count: progress.failures.length, count2: ids.length, summary: failureSummary(progress.failures) }));
    } else {
      useToastStore.getState().push(t("objects.batch_deleted", { count: ids.length }), "success");
    }
    void load();
  };

  // CSV bulk import: one class per import, rows created through
  // the validated backend path; per-row failures are listed.
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importReport, setImportReport] = useState<{ created: number; updated: number; failed: number; failures: string[] } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportColumns, setExportColumns] = useState<string[]>([]);

  const importCSV = async (file: File) => {
    if (!classKey) {
      pushErrorToast(t("objects.import_class_required"));
      return;
    }
    setImportBusy(true);
    setImportReport(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("class", classKey);
      if (folderId > 0) form.append("parent_id", String(folderId));
      const response = await apiFetch("/objects/import", { method: "POST", body: form }, csrfToken ?? "");
      const payload = await response.json() as { created: number; updated: number; failed: number; results: Array<{ row: number; key: string; error?: string }> };
      const failures = (payload.results ?? [])
        .filter((row) => row.error)
        .map((row) => `${t("common.page")} ${row.row} (${row.key}): ${row.error}`);
      setImportReport({ created: payload.created, updated: payload.updated ?? 0, failed: payload.failed, failures });
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setImportBusy(false);
    }
  };

  const openExport = () => {
    setExportColumns(["key", "path", "published", ...visibleColumns.map((column) => column.key)]);
    setExportOpen(true);
  };

  const runMassExport = async () => {
    setExportBusy(true);
    try {
      const response = await apiFetch("/objects/export", {
        method: "POST",
        body: JSON.stringify({
          class: classKey || undefined,
          q: query.trim() || undefined,
          parent_id: folderId > 0 ? folderId : undefined,
          columns: exportColumns,
        }),
      }, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "objekte-export.csv";
      anchor.click();
      URL.revokeObjectURL(url);
      useToastStore.getState().push(t("objects.export_done"), "success");
      setExportOpen(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="grid-tab">
      {!embedded && <h2>{t("objects.grid_title")}</h2>}
      {folderPath && (
        <p className="grid-folder-scope">
          {t("objects.grid_in_folder", { path: folderPath })}{" "}
          {!embedded && (
            <button type="button" onClick={() => openTab({ kind: "object-grid", title: t("objects.grid_title"), ref: 0 })}>
              {t("objects.grid_folder_clear")}
            </button>
          )}
        </p>
      )}
      <div className="grid-toolbar">
        <StudioSelect
          value={classKey}
          options={[
            { value: "", label: t("objects.all_classes") },
            ...classes.map((row) => ({ value: row.key || row.name, label: row.name })),
          ]}
          onChange={(value) => {
            setPage(1);
            setClassKey(value);
          }}
        />
        <StudioSearchInput
          placeholder={t("objects.search_placeholder")}
          aria-label={t("objects.search_placeholder")}
          clearLabel={t("objects.search_placeholder")}
          value={query}
          onChange={(event) => {
            setPage(1);
            setQuery(event.target.value);
          }}
        />
        <span className="grid-total">{total} {t("objects.grid_title")}</span>
        <span className="grid-spacer" />
        <button type="button" onClick={() => setShowColumns(!showColumns)}>
          {t("objects.columns")} <Icon name="expand_more" aria-hidden />
        </button>
        <button type="button" disabled={exportBusy} onClick={openExport}>
          <Icon name="download" aria-hidden /> {t("common.export")}
        </button>
        <button type="button" disabled={!classKey || importBusy} onClick={() => importInputRef.current?.click()}>
          {importBusy ? t("objects.import_busy") : t("objects.import")} <Icon name="upload" aria-hidden />
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importCSV(file);
          }}
        />
        <button type="button" disabled={selected.size === 0 || batchBusy} onClick={() => void batchDelete()}>
          {batchBusy ? batchProgress ?? t("common.delete_busy") : t("common.delete_count", { count: selected.size })}
        </button>
      </div>
      {exportOpen && (
        <Modal
          title={t("objects.export_title")}
          onClose={() => setExportOpen(false)}
          closeDisabled={exportBusy}
          footer={(
            <>
              <button type="button" disabled={exportBusy} onClick={() => setExportOpen(false)}>{t("common.cancel")}</button>
              <button type="button" className="primary" disabled={exportBusy || exportColumns.length === 0} onClick={() => void runMassExport()}>
                {exportBusy ? t("common.save_busy") : t("objects.export_run")}
              </button>
            </>
          )}
        >
          <div className="modal-form">
            <p className="hint">{t("objects.export_hint")}</p>
            <h4>{t("objects.export_columns")}</h4>
            {["id", "key", "path", "class", "published", "created_at", "updated_at",
              ...((classes.find((row) => (row.key || row.name) === classKey)?.definition.fields.map((field) => field.name) ?? []))]
              .filter((column, index, all) => all.indexOf(column) === index)
              .map((column) => (
                <label key={column} className="checkbox">
                  <input
                    type="checkbox"
                    checked={exportColumns.includes(column)}
                    onChange={(event) => setExportColumns((current) => event.target.checked ? [...current, column] : current.filter((candidate) => candidate !== column))}
                  />
                  {column}
                </label>
              ))}
          </div>
        </Modal>
      )}
      {importReport && (
        <div className="grid-import-report">
          <strong>{t("objects.import_done")}: {t("objects.import_created")} {importReport.created}, {t("objects.import_updated")} {importReport.updated}, {t("objects.import_failed")} {importReport.failed}</strong>
          {importReport.failures.length > 0 && (
            <ul>
              {importReport.failures.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {showColumns && columns.length > 0 && (
        <div className="grid-columns-panel">
          <strong>{t("objects.choose_columns")}</strong>
          {columns.map((column) => (
            <label key={column.key} className="checkbox">
              <input
                type="checkbox"
                checked={visibleColumns.some((visible) => visible.key === column.key)}
                onChange={() => toggleColumn(column.key)}
              />
              {column.label}
            </label>
          ))}
        </div>
      )}
      <table className="grid-table">
        <thead>
          <tr>
            <th>
              <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t("common.select_all")} />
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("id")}>
                ID {sortIndicator("id")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("key")}>
                {t("objects.key")} {sortIndicator("key")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("path")}>
                {t("objects.path_column")} {sortIndicator("path")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("class")}>
                {t("objects.class_column")} {sortIndicator("class")}
              </button>
            </th>
            {visibleColumns.map((column) => (
              <th key={column.key}>
                <button type="button" onClick={() => toggleSort(column.key)}>
                  {column.label} {sortIndicator(column.key)}
                </button>
              </th>
            ))}
            <th>
              <button type="button" onClick={() => toggleSort("published")}>
                {t("objects.published_column")} {sortIndicator("published")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("created_at")}>
                {t("common.created_at")} {sortIndicator("created_at")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("updated_at")}>
                {t("common.modified")} {sortIndicator("updated_at")}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={selected.has(row.id) ? "grid-row-selected" : ""}
              onClick={() => openTab({ kind: "object", title: row.path, ref: row.id })}
            >
              <td onClick={(event) => event.stopPropagation()}>
                <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggleRow(row.id)} aria-label={t("objects.select_row", { key: row.key })} />
              </td>
              <td>{row.id}</td>
              <td>{row.key}</td>
              <td>{row.path}</td>
              <td>{row.class}</td>
              {visibleColumns.map((column) => (
                <td key={column.key}>
                  {valueOf(row.data ?? {}, column.key)}
                </td>
              ))}
              <td>{row.published ? "●" : "○"}</td>
              <td>{new Date(row.created_at).toLocaleString()}</td>
              <td>{new Date(row.updated_at).toLocaleString()}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7 + visibleColumns.length} className="grid-empty">
                {t("objects.none_found")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="grid-pagination">
        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="keyboard_arrow_left" aria-hidden /> {t("common.back")}
        </button>
        <span>
          {t("common.page")} {page} / {pages}
        </span>
        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
        </button>
      </div>
    </div>
  );
}
