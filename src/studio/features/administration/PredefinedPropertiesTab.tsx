// Predefined properties: one editable grid of the definitions editors
// can pick for documents, assets and objects. Every cell saves on
// commit; a new definition starts as a draft row on top and is created
// once its name is set, which also suggests the key.
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  deletePredefinedProperty,
  listPredefinedProperties,
  savePredefinedProperty,
  type PredefinedProperty,
} from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { DataGrid, type GridColumn, type GridEditorProps } from "../../ui/DataGrid";
import { Icon } from "../../ui/Icon";
import { ReloadButton } from "../../ui/ReloadButton";
import { StudioButton } from "../../ui/StudioButton";
import { StudioSearchInput } from "../../ui/StudioFormElements";
import { uiConfirmDelete } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { PROPERTY_TYPES } from "../elements/PropertiesTable";
import { propertyTypeLabelKey } from "../elements/PropertyValueEditor";
import { sanitizePropertyKey } from "../elements/propertyKey";
import { draggedLinkID, draggedLinkKind, isLinkType, LinkedElement, WebsiteValueEditor } from "./WebsiteSettingValue";

// A row of the grid: a stored definition or the draft of a new one.
const DRAFT_ID = 0;

const ELEMENT_KINDS = [
  { kind: "document", label: "properties.for_documents" },
  { kind: "asset", label: "properties.for_assets" },
  { kind: "object", label: "properties.for_objects" },
] as const;

const emptyDraft = (): PredefinedProperty => ({
  id: DRAFT_ID, name: "", key: "", type: "text", data: "", description: "", inheritable: false, element_types: [],
});

/** Default value cell: yes/no list and number field, else text or element picker. */
function DefaultValueEditor(props: GridEditorProps<PredefinedProperty>) {
  const t = useT();
  const { row, value, commit, cancel } = props;
  const [draft, setDraft] = useState(String(value ?? ""));
  if (row.type === "bool") {
    return (
      <select className="data-grid-editor" autoFocus value={draft} onChange={(event) => commit(event.target.value)} onBlur={cancel}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") cancel();
        }}
      >
        <option value="">{t("extras.property_value_empty")}</option>
        <option value="true">{t("extras.value_yes")}</option>
        <option value="false">{t("extras.value_no")}</option>
      </select>
    );
  }
  if (row.type === "int") {
    return (
      <input className="data-grid-editor" autoFocus type="number" step="1" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => commit(draft)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") cancel();
          else if (event.key === "Enter") commit(draft);
        }}
      />
    );
  }
  return <WebsiteValueEditor {...props} />;
}

export function PredefinedPropertiesTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [definitions, setDefinitions] = useState<PredefinedProperty[]>([]);
  const [draft, setDraft] = useState<PredefinedProperty | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focusRequest, setFocusRequest] = useState<{ rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    void listPredefinedProperties()
      .then(setDefinitions)
      .catch((err) => pushErrorToast(messageOf(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return definitions;
    return definitions.filter((row) => [row.name, row.key, row.data, row.description].some((value) => value.toLowerCase().includes(needle)));
  }, [definitions, query]);

  const apply = async (row: PredefinedProperty, patch: Partial<PredefinedProperty>) => {
    const next = { ...row, ...patch };
    const checkKey = () => {
      if (definitions.some((other) => other.id !== next.id && other.key === next.key)) {
        throw new Error(t("properties.duplicate_key", { key: next.key }));
      }
    };
    if (row.id === DRAFT_ID) {
      if (patch.name && !next.key) next.key = sanitizePropertyKey(patch.name);
      // Kept in any case: a refused save must not lose what was typed.
      setDraft(next);
      if (!next.name || !next.key) return;
      checkKey();
      const created = await savePredefinedProperty(csrfToken ?? "", next);
      setDraft(null);
      // On top like the draft, so that the next cell belongs to the same row.
      setDefinitions((current) => [created, ...current]);
      setFocusRequest({ rowKey: String(created.id), columnKey: patch.name ? "key" : "type", nonce: Date.now() });
      useToastStore.getState().push(t("properties.created"), "success");
      return;
    }
    if (!next.name || !next.key) throw new Error(t("properties.required_fields"));
    checkKey();
    setDefinitions((current) => current.map((candidate) => (candidate.id === row.id ? next : candidate)));
    try {
      await savePredefinedProperty(csrfToken ?? "", next);
    } catch (err) {
      setDefinitions((current) => current.map((candidate) => (candidate.id === row.id ? row : candidate)));
      throw err;
    }
  };

  const commit = (row: PredefinedProperty, column: string, value: unknown) => {
    const kind = ELEMENT_KINDS.find((candidate) => candidate.kind === column)?.kind;
    if (kind) {
      return apply(row, { element_types: value ? [...row.element_types, kind] : row.element_types.filter((candidate) => candidate !== kind) });
    }
    switch (column) {
      case "name": return apply(row, { name: String(value ?? "").trim() });
      case "key": return apply(row, { key: sanitizePropertyKey(String(value ?? "")) });
      // A value of another type would not fit the new one.
      case "type": return apply(row, { type: String(value), data: "" });
      case "inheritable": return apply(row, { inheritable: !!value });
      case "description": return apply(row, { description: String(value ?? "") });
      default: return apply(row, { data: String(value ?? "") });
    }
  };

  // An element dropped from a tree into the value cell links it.
  const dropLink = async (row: PredefinedProperty, data: DataTransfer) => {
    const kind = draggedLinkKind(Array.from(data.types));
    const id = kind ? draggedLinkID(data, kind) : 0;
    if (!kind || !id) return;
    try {
      await apply(row, { type: kind, data: String(id) });
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const addDraft = () => {
    if (!draft) setDraft(emptyDraft());
    setFocusRequest({ rowKey: String(DRAFT_ID), columnKey: "name", edit: true, nonce: Date.now() });
  };

  const removeRows = async (targets: PredefinedProperty[]) => {
    if (targets.length === 0) return;
    const message = targets.length === 1
      ? t("properties.delete_confirm", { name: targets[0].name })
      : t("common.confirm_delete_many", { count: targets.length });
    if (!(await uiConfirmDelete(message))) return;
    for (const row of targets) {
      try {
        await deletePredefinedProperty(csrfToken ?? "", row.id);
        useToastStore.getState().push(t("properties.deleted", { name: row.name }), "success");
      } catch (err) {
        pushErrorToast(messageOf(err));
      }
    }
    setSelected(new Set());
    load();
  };

  const renderValue = (row: PredefinedProperty) => {
    if (isLinkType(row.type)) return <LinkedElement kind={row.type} value={row.data} />;
    if (row.type === "bool" && row.data) return t(row.data === "true" ? "extras.value_yes" : "extras.value_no");
    return row.data || null;
  };

  const allColumns: GridColumn<PredefinedProperty>[] = [
    { key: "name", required: true, header: t("common.name"), width: 160, editable: true, placeholder: t("fields.required") },
    { key: "key", required: true, header: t("common.key"), width: 150, editable: true, mono: true },
    { key: "type", header: t("common.type"), width: 120, type: "select", editable: true, options: PROPERTY_TYPES.map((type) => ({ value: type, label: t(propertyTypeLabelKey(type)) })) },
    {
      key: "data",
      header: t("properties.default_value"),
      width: 180,
      editable: true,
      editor: (props) => <DefaultValueEditor {...props} />,
      render: renderValue,
      drop: { accepts: (_row, types) => draggedLinkKind(types) !== null, onDrop: dropLink },
    },
    { key: "inheritable", header: t("properties.inheritable"), width: 120, type: "checkbox", editable: true, align: "center" },
    { key: "description", header: t("properties.description"), width: 170, editable: true },
    ...ELEMENT_KINDS.map(({ kind, label }): GridColumn<PredefinedProperty> => ({
      key: kind, header: t(label), width: 115, type: "checkbox", editable: true, align: "center", value: (row) => row.element_types.includes(kind),
    })),
  ];

  const selectedRows = definitions.filter((row) => selected.has(String(row.id)));
  const profile = useColumnProfile("predefined-properties", allColumns);

  return (
    <AdminWorkspace
      extraActions={profile.control}
      meta={t("common.entries_count", { count: definitions.length })}
      search={
        <StudioSearchInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={t("common.search")}
          aria-label={t("common.search")}
          clearLabel={t("common.search")}
        />
      }
      footerLabel={t("properties.nav")}
      footerInfo={
        <>
          <StudioButton icon="add" onClick={addDraft}>
            {t("common.new")}
          </StudioButton>
          <ReloadButton onReload={load} />
          <span className="data-grid-status">{t("properties.kinds_hint")}</span>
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
        ariaLabel={t("properties.nav")}
        rows={draft ? [draft, ...filtered] : filtered}
        columns={profile.columns}
        rowKey={(row) => String(row.id)}
        storageKey="predefined-properties"
        loading={loading}
        onCellCommit={commit}
        focusRequest={focusRequest}
        rowClassName={(row) => (row.id === DRAFT_ID ? "is-draft" : undefined)}
        selection={{ selected, onChange: setSelected }}
        empty={
          <div className="studio-empty">
            <Icon name="tune" aria-hidden />
            <strong>{t(query ? "common.no_entries" : "properties.none_yet")}</strong>
            <StudioButton icon="add" variant="primary" onClick={addDraft}>
              {t("common.new")}
            </StudioButton>
          </div>
        }
        rowActions={(row) =>
          row.id === DRAFT_ID ? (
            <StudioButton icon="close" variant="icon-button" aria-label={t("common.cancel")} title={t("common.cancel")} onClick={() => setDraft(null)} />
          ) : (
            <StudioButton icon="delete" className="icon-button danger" aria-label={t("common.delete")} title={t("common.delete")} onClick={() => void removeRows([row])} />
          )
        }
      />
    </AdminWorkspace>
  );
}
