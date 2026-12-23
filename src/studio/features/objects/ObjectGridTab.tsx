import { PageSizeSelect } from "../../ui/PageSizeSelect";
// Object grid tab: one DataGrid over all objects (or one folder's
// subtree) with class filter, search, server-side sorting and paging.
// Simple class fields (text, number, checkbox, select, date) are edited
// right in the cell and saved per cell against the latest version;
// localized fields edit the chosen language. Read-only cells open the
// object on double-click/Enter. Column choice is per user and class;
// CSV export/import and batch delete stay in the toolbar.
import { workingData } from "./objectWorkingData";
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ActionFooter } from "../../ui/ActionFooter";
import { ReloadButton } from "../../ui/ReloadButton";
import { useGridRefresh } from "../../ui/useGridRefresh";

import {
  deleteObject,
  getObject,
  listClasses,
  objectGrid,
  saveInheritedObject,
  saveObject,
  type ObjectGridRow,
} from "../../../api/endpoints";
import { apiFetch } from "../../../api/client";
import { listLanguages, type Language } from "../../../api/languages";
import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import type { Class, ClassField } from "../../../api/types";
import type { GridCondition } from "../../../api/gridFilters";
import { LinkedCell } from "../../ui/LinkedCell";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { deleteSequential, failureSummary } from "../../shared/gridBatch";
import { CompletenessPill, completenessOf } from "./ObjectCompleteness";
import { EMPTY_OBJECT_FILTER, parseObjectFilter, usableConditions, type ObjectGridFilterState } from "../../shared/gridFilters";
import { messageOf } from "../../shared/messages";
import { BulkEditDialog, type BulkField } from "../../ui/BulkEditDialog";
import { GridFilterControl } from "../../ui/GridFilterControl";
import { TagSelect } from "../../ui/TagSelect";
import { uiConfirmDelete } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { DataGrid, type GridCellType, type GridColumn, type SortState } from "../../ui/DataGrid";
import { folderGridKey, useGridProfileStore } from "../../ui/gridProfile";
import { useColumnProfile } from "../../ui/useColumnProfile";

import { Icon } from "../../ui/Icon";
import { isFieldLocked, useAdminModeStore } from "../../ui/adminModeStore";
import { StudioPager } from "../../ui/StudioPager";
import { ElementGrid } from "../../ui/ElementGrid";
import { StudioCheckbox, StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { Modal } from "../../ui/Modal";
import { ConditionList } from "./ConditionList";
import { useObjectMenu } from "./useObjectMenu";

// Field types that render well in a table; blocks and structured
// fields are skipped.
const GRID_FIELD_TYPES = new Set([
  "input", "textarea", "wysiwyg", "date", "datetime", "time", "select", "multiselect", "asset", "assets", "image",
  "relation", "relations", "checkbox", "number", "slider", "color", "link", "country", "countries", "language",
  "languages", "daterange", "quantityvalue", "newsletteractive", "newsletterconfirmed",
]);

// Field types that hold references to other elements; the grid shows the
// target's name instead of {"type","id"}.
const REFERENCE_TYPES = new Set(["relation", "relations", "asset", "assets", "image"]);

type RefLabels = Record<string, string>;

// referencesOf lists the {type,id} targets of a reference field value.
function referencesOf(field: ClassField, value: unknown): { type: string; id: number }[] {
  const fallback = field.type === "asset" || field.type === "assets" || field.type === "image" ? "asset" : "object";
  const items = Array.isArray(value) ? value : value === null || value === undefined || value === "" ? [] : [value];
  const result: { type: string; id: number }[] = [];
  for (const item of items) {
    if (typeof item === "number") result.push({ type: fallback, id: item });
    else if (isRecord(item) && typeof item.id === "number") result.push({ type: typeof item.type === "string" ? item.type : fallback, id: item.id });
  }
  return result;
}

async function referenceLabel(ref: { type: string; id: number }): Promise<string> {
  if (ref.type === "asset") return (await getAsset(ref.id)).filename;
  if (ref.type === "document") return (await getDocument(ref.id)).key;
  return (await getObject(ref.id)).object.key;
}

// Field types edited in place, mapped to the grid's cell editor.
const INLINE_TYPES: Record<string, GridCellType> = {
  input: "text",
  textarea: "textarea",
  number: "number",
  checkbox: "checkbox",
  select: "select",
  date: "date",
};

const FIELD_PREFIX = "f:";
const PER_PAGE_OPTIONS = [25, 50, 100];

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// fieldValue reads one field of the row data; localized fields carry
// language keys, so pick the wanted language (or the first entry).
function fieldValue(data: Record<string, unknown>, field: ClassField, language: string): unknown {
  const value = data[field.name];
  if (field.localized && isRecord(value)) {
    return value[language] ?? (language ? undefined : Object.values(value)[0]);
  }
  return value;
}

// displayOf renders values the cell editors cannot (assets, lists).
function displayOf(value: unknown, field?: ClassField, labels?: RefLabels): string {
  if (value === null || value === undefined || value === "") return "";
  if (field && REFERENCE_TYPES.has(field.type)) {
    return referencesOf(field, value).map((ref) => labels?.[`${ref.type}:${ref.id}`] ?? `#${ref.id}`).join(", ");
  }
  if (isRecord(value) && field?.type === "quantityvalue") return `${value.value ?? ""} ${value.unit ?? ""}`.trim();
  if (isRecord(value) && field?.type === "daterange") return `${value.from ?? ""} – ${value.to ?? ""}`;
  if (isRecord(value) && field?.type === "link") return String(value.href ?? value.url ?? value.path ?? "");
  if (field?.type === "datetime" && typeof value === "string" && !Number.isNaN(Date.parse(value))) return new Date(value).toLocaleString();
  if (typeof value === "boolean") return value ? "✓" : "—";
  if (Array.isArray(value)) return value.map((item) => (isRecord(item) ? JSON.stringify(item) : String(item))).join(", ");
  if (isRecord(value)) return String(value.path ?? value.filename ?? JSON.stringify(value));
  return String(value);
}

// storedValue converts a cell value into what the object stores.
function storedValue(field: ClassField, value: unknown): unknown {
  switch (field.type) {
    case "checkbox":
      return value === true || value === "true";
    case "number":
      return value === "" || value === null || value === undefined ? undefined : Number(value);
    default:
      return value === null || value === undefined ? "" : String(value);
  }
}

function withField(data: Record<string, unknown>, field: ClassField, language: string, value: unknown) {
  const next = { ...data };
  next[field.name] = field.localized
    ? { ...(isRecord(data[field.name]) ? (data[field.name] as Record<string, unknown>) : {}), [language]: value }
    : value;
  return next;
}

/**
 * footerHost: embedded in a folder tab, the action footer (reload,
 * folder path, pager) renders into this element below the scrolling
 * panel instead of inside the grid.
 */
export function ObjectGridTab({ folderId: folderIdProp, embedded = false, footerHost = null }: { folderId?: number; embedded?: boolean; footerHost?: HTMLElement | null } = {}) {
  const t = useT();
  const openTab = useOpenTab();
  const isAdmin = useAuthStore((state) => Boolean(state.user?.is_admin));
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [classes, setClasses] = useState<Class[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [language, setLanguage] = useState("");
  const [classKey, setClassKey] = useState("");
  const [rows, setRows] = useState<ObjectGridRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState>(null);
  const [published, setPublished] = useState<ObjectGridFilterState["published"]>("");
  const [tag, setTag] = useState(0);
  const [conditions, setConditions] = useState<GridCondition[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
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


  useEffect(() => {
    void listClasses()
      .then((loaded) => setClasses([...loaded].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setClasses([]));
    void listLanguages()
      .then((loaded) => {
        const active = loaded.filter((candidate) => candidate.active);
        setLanguages(active);
        setLanguage((current) => current || (active.find((candidate) => candidate.is_default) ?? active[0])?.code || "");
      })
      .catch(() => setLanguages([]));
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

  const classFields = useMemo<ClassField[]>(() => {
    if (!classKey) return [];
    return classes.find((row) => (row.key || row.name) === classKey)?.definition?.fields ?? [];
  }, [classes, classKey]);

  // Offered dynamic columns: grid-friendly fields of the selected class.
  const fieldColumns = useMemo(() => classFields.filter((field) => GRID_FIELD_TYPES.has(field.type)), [classFields]);


  const order = sort ? `${sort.key.startsWith(FIELD_PREFIX) ? sort.key.slice(FIELD_PREFIX.length) : sort.key} ${sort.dir}` : "";

  const activeConditions = useMemo(() => usableConditions(conditions, classFields), [conditions, classFields]);
  const filter = parseObjectFilter({ class: classKey, q: query.trim(), published, tag, conditions, order });
  const applyFilter = (next: ObjectGridFilterState) => {
    const [column, direction] = next.order.split(" ");
    const isField = (classes.find((row) => (row.key || row.name) === next.class)?.definition?.fields ?? []).some((field) => field.name === column);
    setPage(1);
    setClassKey(next.class);
    setQuery(next.q);
    setPublished(next.published);
    setTag(next.tag);
    setConditions(next.conditions);
    setSort(column ? { key: isField ? `${FIELD_PREFIX}${column}` : column, dir: direction === "desc" ? "desc" : "asc" } : null);
  };

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await objectGrid({
        class: classKey || undefined,
        q: query.trim() || undefined,
        order: order || undefined,
        page,
        per_page: perPage,
        parent: folderId > 0 ? folderId : undefined,
        published: published || undefined,
        tag: tag || undefined,
        conditions: activeConditions,
      });
      if (latest.current !== request) return;
      setRows(result.items);
      setTotal(result.total);
      setPages(Math.max(result.pages, 1));
      setPage(result.page);
      setSelected(new Set());
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      if (latest.current === request) setLoading(false);
    }
  }, [classKey, query, order, page, perPage, folderId, published, tag, activeConditions]);

  useEffect(() => {
    void load();
  }, [load]);
  useGridRefresh(() => void load(), selected.size > 0);


  // commitField saves one cell: reload the object for its latest
  // version, change just this field, save. Inherited objects store
  // the value as an own override. A failure rejects → cell rollback.
  const commitField = async (row: ObjectGridRow, field: ClassField, value: unknown) => {
    const stored = storedValue(field, value);
    const detail = await getObject(row.id);
    const baseVersion = detail.versions[0]?.number ?? 0;
    if (detail.inheritance) {
      const overrides = withField(detail.inheritance.overrides, field, language, stored);
      await saveInheritedObject(csrfToken ?? "", row.id, overrides, baseVersion);
    } else {
      const data = withField(workingData(detail), field, language, stored);
      await saveObject(csrfToken ?? "", row.id, data, baseVersion);
    }
    setRows((current) => current.map((candidate) => (
      candidate.id === row.id
        ? { ...candidate, data: withField(candidate.data ?? {}, field, language, stored), updated_at: new Date().toISOString() }
        : candidate
    )));
    if (row.completeness) {
      // The value is saved; the server rates the completeness.
      const saved = await getObject(row.id).catch(() => null);
      if (saved) {
        const completeness = Object.fromEntries((saved.completeness ?? []).map((entry) => [entry.language, entry.percent]));
        setRows((current) => current.map((candidate) => (candidate.id === row.id ? { ...candidate, completeness } : candidate)));
      }
    }
  };

  // Fields that one plain value describes can be set for many objects.
  const adminMode = useAdminModeStore((state) => state.on);
  const bulkFields = useMemo<BulkField[]>(() => classFields
    .filter((field) => field.type in INLINE_TYPES && (field.type !== "select" || !field.options_provider) && (!isFieldLocked(field) || adminMode))
    .map((field) => ({
      name: field.name,
      label: field.title || field.name.replace(/_/g, " "),
      type: field.type as BulkField["type"],
      localized: field.localized,
      options: field.type === "select" ? field.options ?? [] : undefined,
    })), [classFields, adminMode]);

  // Names of referenced elements, loaded for the visible rows only.
  const [refLabels, setRefLabels] = useState<RefLabels>({});
  const requestedRefs = useRef(new Set<string>());

  const allColumns = useMemo<GridColumn<ObjectGridRow>[]>(() => {
    const dateCell = (_row: ObjectGridRow, value: unknown) => (value ? new Date(String(value)).toLocaleString() : "");
    const dynamic = fieldColumns.map<GridColumn<ObjectGridRow>>((field, index) => {
      const inline = INLINE_TYPES[field.type];
      const options = field.type === "select" && !field.options_provider
        ? [{ value: "", label: "—" }, ...(field.options ?? []).map((option) => ({ value: option, label: option }))]
        : undefined;
      const editable = !!inline && (field.type !== "select" || !!options) && (!field.localized || !!language) && (!isFieldLocked(field) || adminMode);
      return {
        key: `${FIELD_PREFIX}${field.name}`,
        label: field.title || field.name.replace(/_/g, " "),
        hidden: index >= 6,
        header: (
          <span title={field.localized ? `${field.name} · ${language.toUpperCase()}` : field.name}>
            {field.title || field.name.replace(/_/g, " ")}
            {field.localized && <span className="data-grid-lang">{language.toUpperCase()}</span>}
          </span>
        ),
        width: field.type === "checkbox" ? 90 : field.type === "textarea" ? 260 : 170,
        type: editable ? inline : undefined,
        editable,
        options,
        align: field.type === "checkbox" ? "center" : field.type === "number" ? "end" : undefined,
        value: (row) => fieldValue(row.data ?? {}, field, language),
        render: editable ? undefined : (_row, value) => displayOf(value, field, refLabels),
      };
    });
    return [
      { key: "id", header: "ID", width: 70, mono: true, align: "end" },
      { key: "key", header: t("objects.key"), required: true, width: 180, mono: true },
      { key: "path", header: t("objects.path_column"), width: 260, mono: true },
      { key: "class", header: t("objects.class_column"), width: 130 },
      ...(isAdmin ? [{
        key: "grid_linked", header: t("grid.linked"), width: 130,
        render: (row: ObjectGridRow) => <LinkedCell linked={row.grid_linked} />,
      }] : []),
      ...dynamic,
      {
        key: "published",
        header: t("objects.published_column"),
        width: 110,
        render: (row) => (
          <span className={`studio-pill${row.published ? " is-success" : ""}`}>
            {row.published ? t("common.published") : t("common.unpublished")}
          </span>
        ),
      },
      {
        key: "completeness",
        sortable: false,
        header: t("objects.completeness"),
        width: 130,
        hidden: !fieldColumns.some((field) => field.required || field.completeness),
        value: (row) => completenessOf(row.completeness, language) ?? "",
        render: (row, value) => value === "" ? "" : (
          <CompletenessPill
            percent={Number(value)}
            title={Object.entries(row.completeness ?? {}).filter(([code]) => code).map(([code, percent]) => `${code.toUpperCase()} ${percent} %`).join(" · ")}
          />
        ),
      },
      { key: "created_at", header: t("common.created_at"), width: 160, render: dateCell },
      { key: "updated_at", header: t("common.modified"), width: 160, render: dateCell },
    ];
  }, [fieldColumns, language, t, refLabels, adminMode, isAdmin]);

  // Per-user column choice per class (fixed and field columns), stored in the
  // profile on the server. A choice made before in this browser's
  // localStorage (field names only) is moved into the profile once.
  const classProfileKey = `obj.${(classKey || "all").toLowerCase().replace(/[^a-z0-9._-]/g, "-")}`.slice(0, 64);
  const classId = classes.find((row) => (row.key || row.name) === classKey)?.id;
  const profileKey = folderId > 0 ? folderGridKey("object", folderId, classId) : classProfileKey;
  const profile = useColumnProfile(profileKey, allColumns, classProfileKey);
  const columns = profile.columns;
  const profileLoaded = useGridProfileStore((state) => state.loaded);
  const hasProfileLayout = useGridProfileStore((state) => profileKey in state.layouts);
  useEffect(() => {
    if (folderId > 0 || !classKey || !profileLoaded || hasProfileLayout) return;
    const legacyKey = `tonkago:grid:object:${classKey}:columns`;
    try {
      const stored = window.localStorage.getItem(legacyKey);
      const names = stored ? (JSON.parse(stored) as unknown) : null;
      if (!Array.isArray(names) || names.length === 0 || fieldColumns.length === 0) return;
      const fixed = allColumns.filter((column) => !column.key.startsWith(FIELD_PREFIX)).map((column) => column.key);
      const wanted = new Set(names.map((name) => `${FIELD_PREFIX}${String(name)}`));
      const keys = allColumns.map((column) => column.key).filter((key) => fixed.includes(key) || wanted.has(key));
      void useGridProfileStore.getState().save(csrfToken ?? "", profileKey, keys)
        .then(() => window.localStorage.removeItem(legacyKey))
        .catch(() => undefined);
    } catch {
      // Ignore corrupt entries.
    }
  }, [folderId, classKey, profileLoaded, hasProfileLayout, fieldColumns, allColumns, profileKey, csrfToken]);
  const visibleFields = useMemo(
    () => fieldColumns.filter((field) => columns.some((column) => column.key === `${FIELD_PREFIX}${field.name}`)),
    [fieldColumns, columns],
  );
  const hasLocalized = visibleFields.some((field) => field.localized);

  useEffect(() => {
    const wanted = new Map<string, { type: string; id: number }>();
    for (const field of visibleFields) {
      if (!REFERENCE_TYPES.has(field.type)) continue;
      for (const row of rows) {
        for (const ref of referencesOf(field, fieldValue(row.data ?? {}, field, language))) {
          const key = `${ref.type}:${ref.id}`;
          if (!requestedRefs.current.has(key)) wanted.set(key, ref);
        }
      }
    }
    if (wanted.size === 0) return;
    for (const key of wanted.keys()) requestedRefs.current.add(key);
    void Promise.all([...wanted].map(async ([key, ref]) => [key, await referenceLabel(ref).catch(() => `#${ref.id}`)] as const)).then((pairs) => {
      setRefLabels((current) => ({ ...current, ...Object.fromEntries(pairs) }));
    });
  }, [rows, visibleFields, language]);

  const fieldByKey = useMemo(() => new Map(visibleFields.map((field) => [`${FIELD_PREFIX}${field.name}`, field])), [visibleFields]);

  const objectMenu = useObjectMenu(() => void load());
  const openObject = (row: ObjectGridRow) => openTab({ kind: "object", title: row.path, ref: row.id });

  // batchDelete removes the selected objects sequentially.
  const batchDelete = async () => {
    if (selected.size === 0) {
      return;
    }
    if (!(await uiConfirmDelete(t("objects.batch_delete_confirm", { count: selected.size })))) {
      return;
    }
    setBatchBusy(true);
    const ids = [...selected].map(Number);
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
        .map((row) => t("objects.import_row_error", { row: row.row, key: row.key, error: row.error ?? "" }));
      setImportReport({ created: payload.created, updated: payload.updated ?? 0, failed: payload.failed, failures });
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setImportBusy(false);
    }
  };

  const openExport = () => {
    setExportColumns(["key", "path", "published", ...visibleFields.map((field) => field.name)]);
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
          published: published ? published === "true" : undefined,
          tag: tag || undefined,
          conditions: activeConditions,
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

  const search = (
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
  );

  const pagination = (
    <>
      <StudioPager variant="grid" page={page} pages={pages} onPage={setPage} />
      <PageSizeSelect
        value={perPage}
        sizes={PER_PAGE_OPTIONS}
        label={t("dependencies.per_page")}
        suffix={"/ " + t("common.page")}
        onChange={size => { setPage(1); setPerPage(size); }}
      />
    </>
  );

  return (
    <ElementGrid
      kind="object"
      title={t("objects.grid_title")}
      icon="table_view"
      total={total}
      embedded={embedded}
      search={search}
      pagination={!embedded && pagination}
      scope={folderPath && !embedded && (
        <p className="grid-folder-scope">
          <Icon name="folder" aria-hidden /> {t("objects.grid_in_folder", { path: folderPath })}{" "}
          {!embedded && (
            <StudioButton variant="ghost" onClick={() => openTab({ kind: "object-grid", title: t("objects.grid_title"), ref: 0 })}>
              {t("objects.grid_folder_clear")}
            </StudioButton>
          )}
        </p>
      )}
      toolbar={(
        <>
          <StudioSelect
            value={classKey}
            options={[
              { value: "", label: t("objects.all_classes") },
              ...classes.map((row) => ({ value: row.key || row.name, label: row.name })),
            ]}
            onChange={(value) => {
              setPage(1);
              setSort(null);
              setConditions([]);
              setClassKey(value);
            }}
          />
          {hasLocalized && languages.length > 1 && (
            <StudioSelect
              value={language}
              options={languages.map((candidate) => ({ value: candidate.code, label: candidate.name || candidate.code }))}
              onChange={setLanguage}
            />
          )}
          <GridFilterControl<ObjectGridFilterState>
            grid="object"
            value={filter}
            empty={EMPTY_OBJECT_FILTER}
            active={(published ? 1 : 0) + (tag ? 1 : 0) + activeConditions.length}
            parse={parseObjectFilter}
            onApply={applyFilter}
          >
            {(draft, change) => (
              <>
                <div className="field">
                  <span>{t("objects.class_column")}</span>
                  <StudioSelect
                    value={draft.class}
                    ariaLabel={t("objects.class_column")}
                    searchable
                    options={[{ value: "", label: t("objects.all_classes") }, ...classes.map((row) => ({ value: row.key || row.name, label: row.name }))]}
                    onChange={(value) => change({ class: value, conditions: [], order: "" })}
                  />
                </div>
                <div className="field">
                  <span>{t("objects.published_column")}</span>
                  <StudioSelect
                    value={draft.published}
                    ariaLabel={t("objects.published_column")}
                    options={[{ value: "", label: t("common.all") }, { value: "true", label: t("common.published") }, { value: "false", label: t("common.unpublished") }]}
                    onChange={(value) => change({ published: value as ObjectGridFilterState["published"] })}
                  />
                </div>
                <div className="field">
                  <span>{t("grid.tag")}</span>
                  <TagSelect value={draft.tag} emptyLabel={t("common.all")} ariaLabel={t("grid.tag")} onChange={(value) => change({ tag: value })} />
                </div>
                <h4>{t("grid.conditions")}</h4>
                {draft.class ? (
                  <ConditionList
                    fields={classes.find((row) => (row.key || row.name) === draft.class)?.definition?.fields ?? []}
                    languages={languages}
                    language={language}
                    conditions={draft.conditions}
                    onChange={(next) => change({ conditions: next })}
                  />
                ) : <p className="hint">{t("grid.conditions_need_class")}</p>}
              </>
            )}
          </GridFilterControl>
          {embedded && search}
          {embedded && <span className="grid-total">{t("common.entries_count", { count: total })}</span>}
          <span className="grid-spacer" />
          {profile.control}
          <StudioButton icon="download" variant="ghost" disabled={exportBusy} onClick={openExport}>
            {t("common.export")}
          </StudioButton>
          <StudioButton icon="upload" variant="ghost" busy={importBusy} busyLabel={t("objects.import_busy")} disabled={!classKey} onClick={() => importInputRef.current?.click()}>
            {t("objects.import")}
          </StudioButton>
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
          {selected.size > 0 && (
            <StudioButton icon="edit_note" disabled={batchBusy} onClick={() => setBulkOpen(true)}>
              {t("grid.bulk_edit", { count: selected.size })}
            </StudioButton>
          )}
          {selected.size > 0 && (
            <StudioButton busy={batchBusy} busyLabel={batchProgress ?? t("common.delete_busy")} icon="delete" variant="danger" onClick={() => void batchDelete()}>
              {t("common.delete_count", { count: selected.size })}
            </StudioButton>
          )}
        </>
      )}
    >
      {bulkOpen && (
        <BulkEditDialog
          grid="object"
          ids={[...selected].map(Number)}
          fields={bulkFields}
          languages={languages}
          language={language}
          fieldsHint={classKey ? undefined : t("grid.bulk_need_class")}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setBulkOpen(false);
            void load();
          }}
        />
      )}
      {exportOpen && (
        <Modal
          title={t("objects.export_title")}
          onClose={() => setExportOpen(false)}
          closeDisabled={exportBusy}
          footer={(
            <>
              <button type="button" disabled={exportBusy} onClick={() => setExportOpen(false)}>{t("common.cancel")}</button>
              <StudioButton icon="download" busy={exportBusy} busyLabel={t("common.loading")} variant="primary" disabled={exportColumns.length === 0} onClick={() => void runMassExport()}>
                {t("objects.export_run")}
              </StudioButton>
            </>
          )}
        >
          <div className="modal-form">
            <p className="hint">{t("objects.export_hint")}</p>
            <h4>{t("objects.export_columns")}</h4>
            {["id", "key", "path", "class", "published", "created_at", "updated_at", ...classFields.map((field) => field.name)]
              .filter((column, index, all) => all.indexOf(column) === index)
              .map((column) => (
                <label key={column} className="checkbox">
                  <StudioCheckbox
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
          <strong>{t("objects.import_summary", { created: importReport.created, updated: importReport.updated, failed: importReport.failed })}</strong>
          {importReport.failures.length > 0 && (
            <ul>
              {importReport.failures.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {objectMenu.element}
      <DataGrid<ObjectGridRow>
        rows={rows}
        columns={columns}
        rowKey={(row) => String(row.id)}
        ariaLabel={t("objects.grid_title")}
        loading={loading}
        key={profileKey}
        storageKey={profileKey}
        selection={{ selected, onChange: setSelected }}
        sort={sort}
        onSortChange={(next) => {
          setPage(1);
          setSort(next);
        }}
        onRowOpen={openObject}
        onRowContextMenu={(row, event) => objectMenu.open(row, event.clientX, event.clientY)}
        onCellCommit={(row, key, value) => {
          const field = fieldByKey.get(key);
          return field ? commitField(row, field, value) : undefined;
        }}
        rowActions={(row) => (
          <StudioButton icon="open_in_new" variant="icon-button" title={t("common.open")} aria-label={t("common.open")} onClick={() => openObject(row)} />
        )}
        empty={t("objects.none_found")}
      />
      {embedded && (
        // Folder view: the shared action footer with reload + folder path.
        footerHost && createPortal(<ActionFooter
          label={t("objects.grid_title")}
          info={
            <>
              <ReloadButton onReload={() => void load()} />
              {folderPath && (
                <span className="data-grid-status">
                  <Icon name="folder" aria-hidden /> {folderPath}
                </span>
              )}
            </>
          }
        >
          {pagination}
        </ActionFooter>, footerHost)
      )}
    </ElementGrid>
  );
}
