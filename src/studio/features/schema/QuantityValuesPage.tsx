// Quantity values (Mengenwerte): one editable grid of unit
// definitions (id, abbreviation, name, base unit, factor, offset,
// converter). Every cell saves on commit; a new unit starts as a
// draft row on top and is created once its id is set. CSV export
// and import live in the head's "more" menu.
import { useCallback, useEffect, useMemo, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { ReloadButton } from "../../ui/ReloadButton";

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

type Row = QuantityUnit & { draft?: boolean };

const DRAFT_KEY = "\u0000draft";

const emptyDraft = (): Row => ({ id: "", abbreviation: "", name: "", base_unit: "", factor: 1, offset: 0, converter: "", draft: true });

const payloadOf = (row: Row): QuantityUnit => ({
  id: row.id,
  abbreviation: row.abbreviation,
  name: row.name,
  base_unit: row.base_unit,
  factor: row.factor,
  offset: row.offset,
  converter: row.converter,
});

export function QuantityValuesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [units, setUnits] = useState<QuantityUnit[]>([]);
  const [draft, setDraft] = useState<Row | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focusRequest, setFocusRequest] = useState<{ rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    void apiJson<QuantityUnit[]>("/quantity-values")
      .then(setUnits)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return units;
    return units.filter((unit) =>
      [unit.id, unit.abbreviation, unit.name, unit.base_unit, unit.converter].some((value) => (value ?? "").toLowerCase().includes(needle)));
  }, [units, query]);

  const gridRows: Row[] = draft ? [draft, ...filtered] : filtered;
  const rowKey = (row: Row) => (row.draft ? DRAFT_KEY : row.id);

  const baseOptions = useMemo(
    () => [{ value: "", label: "—" }, ...units.map((unit) => ({ value: unit.id, label: unit.abbreviation ? `${unit.abbreviation} (${unit.id})` : unit.id }))],
    [units],
  );

  const commit = async (row: Row, key: string, value: unknown) => {
    const patch: Partial<Row> = {};
    if (key === "factor" || key === "offset") {
      (patch as Record<string, unknown>)[key] = value === null || value === "" ? (key === "factor" ? 1 : 0) : Number(value);
    } else {
      (patch as Record<string, unknown>)[key] = String(value ?? "").trim();
    }
    const next: Row = { ...row, ...patch };
    if (row.draft) {
      if (!next.id) {
        setDraft(next);
        return;
      }
      if (units.some((unit) => unit.id === next.id)) throw new Error(t("quantityvalues.duplicate_id", { id: next.id }));
      await apiJson("/quantity-values", { method: "POST", body: JSON.stringify(payloadOf(next)) }, csrfToken ?? "");
      setDraft(null);
      useToastStore.getState().push(t("quantityvalues.saved"), "success");
      load();
      return;
    }
    setUnits((current) => current.map((unit) => (unit.id === row.id ? next : unit)));
    try {
      await apiJson(`/quantity-values/${encodeURIComponent(row.id)}`, { method: "PUT", body: JSON.stringify(payloadOf(next)) }, csrfToken ?? "");
    } catch (err) {
      setUnits((current) => current.map((unit) => (unit.id === row.id ? row : unit)));
      throw err;
    }
  };

  const addDraft = () => {
    if (!draft) setDraft(emptyDraft());
    setFocusRequest({ rowKey: DRAFT_KEY, columnKey: "id", edit: true, nonce: Date.now() });
  };

  const removeRows = async (targets: QuantityUnit[]) => {
    if (targets.length === 0) return;
    const message = targets.length === 1
      ? t("quantityvalues.delete_confirm", { name: targets[0].name || targets[0].id })
      : t("common.confirm_delete_many", { count: targets.length });
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) return;
    for (const unit of targets) {
      try {
        await apiFetch(`/quantity-values/${encodeURIComponent(unit.id)}`, { method: "DELETE" }, csrfToken ?? "");
      } catch (err) {
        pushErrorToast(messageOf(err));
      }
    }
    useToastStore.getState().push(t("quantityvalues.deleted"), "success");
    setSelected(new Set());
    load();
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

  const importCSV = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const result = await apiJson<{ imported: number }>("/quantity-values/import", {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: await file.text(),
        }, csrfToken ?? "");
        useToastStore.getState().push(t("quantityvalues.imported", { count: result.imported }), "success");
        load();
      } catch (err) {
        pushErrorToast(messageOf(err));
      }
    };
    input.click();
  };

  const allColumns: GridColumn<Row>[] = [
    { key: "id", required: true, header: t("quantityvalues.id"), width: 140, mono: true, editable: (row) => !!row.draft, placeholder: "kg" },
    { key: "abbreviation", header: t("quantityvalues.abbreviation"), width: 120, editable: true },
    { key: "name", header: t("quantityvalues.name"), width: 200, editable: true },
    {
      key: "base_unit",
      header: t("quantityvalues.base_unit"),
      width: 160,
      type: "select",
      editable: true,
      options: baseOptions,
      render: (row) => (row.base_unit ? baseOptions.find((option) => option.value === row.base_unit)?.label ?? row.base_unit : null),
    },
    { key: "factor", header: t("quantityvalues.factor"), width: 110, type: "number", editable: true, align: "end" },
    { key: "offset", header: t("quantityvalues.offset"), width: 110, type: "number", editable: true, align: "end" },
    { key: "converter", header: t("quantityvalues.converter"), width: 200, editable: true, mono: true },
  ];

  const selectedUnits = units.filter((unit) => selected.has(unit.id));

  const profile = useColumnProfile("quantity-values", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: units.length })}
      actions={
        <>
          <FooterMoreMenu
            label={t("classes.more")}
            items={[
              { label: t("common.export"), icon: "download", onClick: () => void exportCSV() },
              { label: t("common.import"), icon: "upload", onClick: importCSV },
            ]}
          />
        </>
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
      footerLabel={t("quantityvalues.title")}
      footerInfo={
        <>
          <button type="button" onClick={addDraft}>
            <Icon name="add" aria-hidden /> {t("common.new")}
          </button>
          <ReloadButton onReload={load} />
          <span className="data-grid-status">{t("grid.edit_hint")}</span>
        </>
      }
      footerActions={
        <>
          {selectedUnits.length > 0 && (
            <button type="button" className="danger" onClick={() => void removeRows(selectedUnits)}>
              <Icon name="delete" aria-hidden /> {t("common.delete_selected", { count: selectedUnits.length })}
            </button>
          )}
          <span className="data-grid-status">{t("common.entries_count", { count: filtered.length })}</span>
        </>
      }
    >
      <DataGrid
        ariaLabel={t("quantityvalues.title")}
        rows={gridRows}
        columns={profile.columns}
        rowKey={rowKey}
        storageKey="quantity-values"
        loading={loading}
        onCellCommit={commit}
        focusRequest={focusRequest}
        rowClassName={(row) => (row.draft ? "is-draft" : undefined)}
        selection={{ selected, onChange: setSelected }}
        empty={
          <div className="studio-empty">
            <Icon name="straighten" aria-hidden />
            <strong>{t("quantityvalues.select_hint")}</strong>
            <button type="button" className="primary" onClick={addDraft}>
              <Icon name="add" aria-hidden /> {t("common.new")}
            </button>
          </div>
        }
        rowActions={(row) =>
          row.draft ? (
            <button type="button" className="icon-button" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={() => setDraft(null)}>
              <Icon name="close" aria-hidden />
            </button>
          ) : (
            <button type="button" className="icon-button danger" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => void removeRows([row])}>
              <Icon name="delete" aria-hidden />
            </button>
          )
        }
      />
    </AdminWorkspace>
  );
}
