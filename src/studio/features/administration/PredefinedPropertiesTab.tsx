// Predefined properties tab of the Verwaltungsbereich (editor-style):
// global property definitions editors can pull onto elements (with
// inheritance and per element kind visibility).
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import {
  deletePredefinedProperty,
  listPredefinedProperties,
  savePredefinedProperty,
  type PredefinedProperty,
} from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { Icon } from "../../ui/Icon";

function emptyDraft(): Omit<PredefinedProperty, "id" | "created_at" | "updated_at"> {
  return { name: "", key: "", type: "text", data: "", description: "", inheritable: false, element_types: [] };
}

export function PredefinedPropertiesTab() {
  const t = useT();
  const propertyTypes = [
    { value: "text", label: t("properties.type_text") },
    { value: "int", label: t("properties.type_number") },
    { value: "bool", label: t("properties.type_yesno") },
    { value: "select", label: t("properties.type_select") },
    { value: "document", label: t("properties.type_document") },
    { value: "asset", label: t("properties.type_asset") },
    { value: "object", label: t("properties.type_object") },
  ];
  const elementKinds = [
    { value: "document", label: t("properties.for_documents") },
    { value: "asset", label: t("properties.for_assets") },
    { value: "object", label: t("properties.for_objects") },
  ];
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [definitions, setDefinitions] = useState<PredefinedProperty[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null); // null = closed
  const [draft, setDraft] = useState(emptyDraft());
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void listPredefinedProperties()
      .then(setDefinitions)
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  const startCreate = () => {
    setEditingId(-1);
    setDraft(emptyDraft());
    setError(null);
    setNotice(null);
  };

  const startEdit = (definition: PredefinedProperty) => {
    setEditingId(definition.id);
    setDraft({
      name: definition.name,
      key: definition.key,
      type: definition.type,
      data: definition.data,
      description: definition.description,
      inheritable: definition.inheritable,
      element_types: definition.element_types,
    });
    setError(null);
    setNotice(null);
  };

  const toggleElementType = (kind: string) => {
    setDraft((current) => ({
      ...current,
      element_types: current.element_types.includes(kind)
        ? current.element_types.filter((candidate) => candidate !== kind)
        : [...current.element_types, kind],
    }));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { ...draft, id: editingId !== null && editingId > 0 ? editingId : undefined };
      await savePredefinedProperty(csrfToken ?? "", payload);
      setNotice(editingId !== null && editingId > 0 ? t("properties.saved") : t("properties.created"));
      setEditingId(null);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (definition: PredefinedProperty) => {
    if (!(await uiConfirm(t("properties.delete_confirm", { name: definition.name }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deletePredefinedProperty(csrfToken ?? "", definition.id);
      setNotice(t("properties.deleted", { name: definition.name }));
      if (editingId === definition.id) {
        setEditingId(null);
      }
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const kindLabels = (kinds: string[]) =>
    elementKinds.filter((kind) => kinds.includes(kind.value))
      .map((kind) => kind.label)
      .join(", ");

  return (
    <div className="predefined-properties-tab">
      <h2>{t("properties.nav")}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <button type="button" className="sidebar-action" onClick={startCreate}>
        <Icon name="add" aria-hidden /> {t("properties.new_definition")}
      </button>
      {editingId !== null && (
        <div className="predefined-form">
          <h3>{editingId > 0 ? t("properties.edit_definition") : t("properties.new_definition")}</h3>
          <label>
            {t("common.name")}
            <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label>
            {t("properties.key_label")}
            <input value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} />
          </label>
          <label>
            {t("common.type")}
            <select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
              {propertyTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("properties.default_value")}
            <input value={draft.data} onChange={(event) => setDraft({ ...draft, data: event.target.value })} />
          </label>
          <label>
            {t("properties.description")}
            <input
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={draft.inheritable}
              onChange={(event) => setDraft({ ...draft, inheritable: event.target.checked })}
            />
            {t("properties.inheritable_hint")}
          </label>
          <fieldset>
            <legend>{t("properties.offered_for")}</legend>
            {elementKinds.map((kind) => (
              <label key={kind.value} className="checkbox">
                <input
                  type="checkbox"
                  checked={draft.element_types.includes(kind.value)}
                  onChange={() => toggleElementType(kind.value)}
                />
                {kind.label}
              </label>
            ))}
          </fieldset>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? t("common.save_busy") : t("common.save")}
            </button>
            <button type="button" onClick={() => setEditingId(null)}>
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}
      <table className="predefined-table">
        <thead>
          <tr>
            <th>{t("common.name")}</th>
            <th>Key</th>
            <th>{t("common.type")}</th>
            <th>{t("properties.value")}</th>
            <th>{t("properties.inheritable")}</th>
            <th>{t("properties.for_elements")}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {definitions.map((definition) => (
            <tr key={definition.id}>
              <td>{definition.name}</td>
              <td>{definition.key}</td>
              <td>{definition.type}</td>
              <td>{definition.data}</td>
              <td>{definition.inheritable ? "✓" : ""}</td>
              <td>{kindLabels(definition.element_types)}</td>
              <td>
                <button type="button" onClick={() => startEdit(definition)}>
                  {t("common.edit")}
                </button>
                <button
                  type="button"
                  className="tree-row-action"
                  aria-label={t("properties.delete_row", { name: definition.name })}
                  onClick={() => void remove(definition)}
                >
                  <Icon name="close" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {definitions.length === 0 && (
            <tr>
              <td colSpan={7}>{t("properties.none_yet")}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
