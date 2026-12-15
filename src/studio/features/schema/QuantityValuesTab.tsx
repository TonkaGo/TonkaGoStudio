// Quantity values tab (ReferenceCMS Mengenwerte): grid of unit
// definitions (id, abbreviation, name, base unit, factor,
// offset, converter) with search, sorting and pagination.
// Row click edits in the shared Modal; create uses the same
// dialog. CSV export/import lives in the footer like ReferenceCMS.
// All markup reuses the studio grid classes + Modal + ActionFooter.
import { useT } from "../../i18n";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioPager } from "../../ui/StudioPager";
import { StudioSelect } from "../../ui/StudioSelect";
import { useEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { Modal } from "../../ui/Modal";
import { Icon } from "../../ui/Icon";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

interface QuantityUnit {
  id: string;
  abbreviation: string;
  name: string;
  base_unit: string;
  factor: number;
  offset: number;
  converter: string;
  updated_at?: string;
}

type SortKey = "id" | "abbreviation" | "name" | "base_unit" | "factor" | "offset" | "converter";

const PAGE_SIZES = [20, 50, 100];

async function listUnits(): Promise<QuantityUnit[]> {
  const { apiJson } = await import("../../../api/client");
  return apiJson<QuantityUnit[]>("/quantity-values");
}

export interface QuantityUnitSummary {
  id: string;
  abbreviation: string;
  name: string;
}

export interface QuantityActions {
  save: () => void;
  discard: () => void;
  exportCSV: () => void;
  importQuantity: () => void;
  reloadQuantity: () => void;
  deleteUnit: () => void;
  busy: boolean;
  canDelete: boolean;
}

export function QuantityValuesTab({
  embedded,
  unitId,
  onActions,
  onCreated,
  onDeleted,
}: {
  embedded?: boolean;
  unitId?: string | null;
  onActions?: (actions: QuantityActions | null) => void;
  onCreated?: (id: string) => void;
  onDeleted?: () => void;
} = {}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [units, setUnits] = useState<QuantityUnit[]>([]);
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<QuantityUnit | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = () => {
    void listUnits()
      .then(setUnits)
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? units.filter((unit) =>
          [unit.id, unit.abbreviation, unit.name, unit.base_unit, unit.converter]
            .some((value) => (value ?? "").toLowerCase().includes(q)))
      : [...units];
    rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp = typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av ?? "").localeCompare(String(bv ?? ""));
      return ascending ? cmp : -cmp;
    });
    return rows;
  }, [units, query, sortKey, ascending]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setAscending((value) => !value);
    } else {
      setSortKey(key);
      setAscending(true);
    }
  };
  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (ascending ? " ↑" : " ↓") : "";

  const openCreate = () => {
    setIsNew(true);
    setEditing({ id: "", abbreviation: "", name: "", base_unit: "", factor: 1, offset: 0, converter: "" });
  };

  const openEdit = (unit: QuantityUnit) => {
    setIsNew(false);
    setEditing({ ...unit });
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const path = isNew ? "/quantity-values" : `/quantity-values/${encodeURIComponent(editing.id)}`;
      const { apiJson } = await import("../../../api/client");
      await apiJson(path, {
        method: isNew ? "POST" : "PUT",
        body: JSON.stringify(editing),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("quantityvalues.saved"), "success");
      load();
      if (embedded) {
        onCreated?.(editing.id);
      } else {
        setEditing(null);
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (unit: QuantityUnit) => {
    if (!(await uiConfirm(t("quantityvalues.delete_confirm", { name: unit.name || unit.id })))) {
      return;
    }
    try {
      await apiFetch(`/quantity-values/${encodeURIComponent(unit.id)}`, { method: "DELETE" }, csrfToken ?? "");
      useToastStore.getState().push(t("quantityvalues.deleted"), "success");
      load();
      if (embedded) onDeleted?.();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const exportCSV = async () => {
    try {
      const response = await apiFetch("/quantity-values/export");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "quantity-values.csv";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importFile = async (file: File) => {
    setBusy(true);
    try {
      const text = await file.text();
      const { apiJson } = await import("../../../api/client");
      const result = await apiJson<{ imported: number }>("/quantity-values/import", {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: text,
      }, csrfToken ?? "");
      useToastStore.getState().push(t("quantityvalues.imported", { count: result.imported }), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  useEffect(() => {
    if (!embedded) return;
    if (unitId === "new") {
      if (!isNew || !editing) openCreate();
      return;
    }
    if (unitId) {
      const unit = units.find((candidate) => candidate.id === unitId);
      if (unit && editing?.id !== unit.id) {
        openEdit(unit);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, unitId, units]);

  const reloadQuantity = () => {
    load();
  };

  const discardQuantity = () => {
    if (embedded && !isNew && editing) {
      const unit = units.find((candidate) => candidate.id === editing.id);
      if (unit) openEdit(unit);
    } else {
      setEditing(null);
    }
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: discardQuantity,
      exportCSV: () => void exportCSV(),
      importQuantity: () => fileRef.current?.click(),
      reloadQuantity,
      deleteUnit: () => {
        if (editing) void remove(editing);
      },
      busy,
      canDelete: !isNew,
    });
  });

  const patch = (field: keyof QuantityUnit, value: string | number) => {
    setEditing((current) => (current ? { ...current, [field]: value } : current));
  };

  return (
    <div className="grid-tab quantity-values-tab">
      {!embedded && (
        <>
      <div className="grid-toolbar">
        <strong>{t("quantityvalues.title")}</strong>
        <button type="button" onClick={openCreate}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        <span className="grid-spacer" />
        <StudioSearchInput
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          clearLabel={t("common.search")}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setPage(1); }}
        />
      </div>
      <table className="grid-table">
        <thead>
          <tr>
            {(["id", "abbreviation", "name", "base_unit", "factor", "offset", "converter"] as SortKey[]).map((key) => (
              <th key={key}>
                <button type="button" onClick={() => toggleSort(key)}>
                  {t(`quantityvalues.${key}`)} {sortIndicator(key)}
                </button>
              </th>
            ))}
            <th>{t("common.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((unit) => (
            <tr key={unit.id} onClick={() => openEdit(unit)}>
              <td>{unit.id}</td>
              <td>{unit.abbreviation}</td>
              <td>{unit.name}</td>
              <td>{unit.base_unit}</td>
              <td>{unit.factor}</td>
              <td>{unit.offset}</td>
              <td>{unit.converter}</td>
              <td onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  className="tree-row-action"
                  aria-label={t("common.delete")}
                  onClick={() => void remove(unit)}
                >
                  <Icon name="delete" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {pageRows.length === 0 && (
            <tr><td colSpan={8} className="grid-empty">{t("quantityvalues.none")}</td></tr>
          )}
        </tbody>
      </table>
      <div className="grid-pagination">
        <button type="button" onClick={() => void exportCSV()}>
          <Icon name="download" aria-hidden /> {t("common.export")}
        </button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Icon name="upload" aria-hidden /> {t("common.import")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
          }}
        />
        <span className="grid-spacer" />
        <button type="button" aria-label={t("common.reload")} title={t("common.reload")} onClick={load}>
          <Icon name="refresh" aria-hidden />
        </button>
        <span>{filtered.length} {t("quantityvalues.entries")}</span>
        <StudioPager flush page={currentPage} pages={pages} onPage={setPage} text={`${currentPage} / ${pages}`} />
        <StudioSelect
          ariaLabel={t("common.per_page")}
          value={String(pageSize)}
          options={PAGE_SIZES.map((size) => ({ value: String(size), label: `${size} / ${t("common.page")}` }))}
          onChange={(value) => { setPageSize(Number(value)); setPage(1); }}
        />
      </div>

        </>
      )}
      {editing && (embedded ? (
          <div className="quantity-panel">
          <div className="modal-form">
            <label className="field">
              <span>{t("quantityvalues.id")}</span>
              <input value={editing.id} disabled={!isNew} onChange={(event) => patch("id", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.abbreviation")}</span>
              <input value={editing.abbreviation} onChange={(event) => patch("abbreviation", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.name")}</span>
              <input value={editing.name} onChange={(event) => patch("name", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.base_unit")}</span>
              <input value={editing.base_unit} onChange={(event) => patch("base_unit", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.factor")}</span>
              <input type="number" step="any" value={editing.factor} onChange={(event) => patch("factor", Number(event.target.value))} />
              <span className="hint">{t("quantityvalues.factor_hint")}</span>
            </label>
            <label className="field">
              <span>{t("quantityvalues.offset")}</span>
              <input type="number" step="any" value={editing.offset} onChange={(event) => patch("offset", Number(event.target.value))} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.converter")}</span>
              <input value={editing.converter} onChange={(event) => patch("converter", event.target.value)} />
              <span className="hint">{t("quantityvalues.converter_hint")}</span>
            </label>
          </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
              }}
            />
          </div>
        ) : (
      
        <Modal
          title={isNew ? t("quantityvalues.new") : t("quantityvalues.edit_title", { target: editing.name || editing.id })}
          onClose={() => setEditing(null)}
          closeDisabled={busy}
          footer={(
            <>
              <button type="button" disabled={busy} onClick={() => setEditing(null)}>
                {t("common.cancel")}
              </button>
              <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
                {t("common.save")}
              </button>
            </>
          )}
        >
          <div className="modal-form">
            <label className="field">
              <span>{t("quantityvalues.id")}</span>
              <input value={editing.id} disabled={!isNew} onChange={(event) => patch("id", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.abbreviation")}</span>
              <input value={editing.abbreviation} onChange={(event) => patch("abbreviation", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.name")}</span>
              <input value={editing.name} onChange={(event) => patch("name", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.base_unit")}</span>
              <input value={editing.base_unit} onChange={(event) => patch("base_unit", event.target.value)} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.factor")}</span>
              <input type="number" step="any" value={editing.factor} onChange={(event) => patch("factor", Number(event.target.value))} />
              <span className="hint">{t("quantityvalues.factor_hint")}</span>
            </label>
            <label className="field">
              <span>{t("quantityvalues.offset")}</span>
              <input type="number" step="any" value={editing.offset} onChange={(event) => patch("offset", Number(event.target.value))} />
            </label>
            <label className="field">
              <span>{t("quantityvalues.converter")}</span>
              <input value={editing.converter} onChange={(event) => patch("converter", event.target.value)} />
              <span className="hint">{t("quantityvalues.converter_hint")}</span>
            </label>
          </div>
        </Modal>
      ))}
    </div>
  );
}
