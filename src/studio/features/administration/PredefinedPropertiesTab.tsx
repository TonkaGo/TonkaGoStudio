// Predefined properties tab of the Verwaltungsbereich (editor-style):
// global property definitions editors can pull onto elements (with
// inheritance and per element kind visibility).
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

const PROPERTY_TYPES = [
  { value: "text", label: "Text" },
  { value: "int", label: "Zahl" },
  { value: "bool", label: "Ja/Nein" },
  { value: "select", label: "Auswahl" },
  { value: "document", label: "Dokument-Referenz" },
  { value: "asset", label: "Asset-Referenz" },
  { value: "object", label: "Objekt-Referenz" },
];

const ELEMENT_KINDS = [
  { value: "document", label: "Dokumente" },
  { value: "asset", label: "Assets" },
  { value: "object", label: "Objekte" },
];

function emptyDraft(): Omit<PredefinedProperty, "id" | "created_at" | "updated_at"> {
  return { name: "", key: "", type: "text", data: "", description: "", inheritable: false, element_types: [] };
}

export function PredefinedPropertiesTab() {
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
      setNotice(editingId !== null && editingId > 0 ? "Definition gespeichert." : "Definition angelegt.");
      setEditingId(null);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (definition: PredefinedProperty) => {
    if (!(await uiConfirm(`Vordefinierte Property „${definition.name}“ löschen?`, { title: "Löschen", confirmLabel: "Löschen", danger: true }))) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deletePredefinedProperty(csrfToken ?? "", definition.id);
      setNotice(`Definition „${definition.name}“ gelöscht.`);
      if (editingId === definition.id) {
        setEditingId(null);
      }
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const kindLabels = (kinds: string[]) =>
    ELEMENT_KINDS.filter((kind) => kinds.includes(kind.value))
      .map((kind) => kind.label)
      .join(", ");

  return (
    <div className="predefined-properties-tab">
      <h2>Vordefinierte Properties</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <button type="button" className="sidebar-action" onClick={startCreate}>
        <Icon name="add" aria-hidden /> Neue Definition
      </button>
      {editingId !== null && (
        <div className="predefined-form">
          <h3>{editingId > 0 ? "Definition bearbeiten" : "Neue Definition"}</h3>
          <label>
            Name
            <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <label>
            Key (Bezeichner am Element)
            <input value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} />
          </label>
          <label>
            Typ
            <select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
              {PROPERTY_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Standardwert
            <input value={draft.data} onChange={(event) => setDraft({ ...draft, data: event.target.value })} />
          </label>
          <label>
            Beschreibung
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
            Vererbbar (Kinder erben die Property)
          </label>
          <fieldset>
            <legend>Angeboten für</legend>
            {ELEMENT_KINDS.map((kind) => (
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
              {busy ? "Speichern …" : "Speichern"}
            </button>
            <button type="button" onClick={() => setEditingId(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
      <table className="predefined-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Key</th>
            <th>Typ</th>
            <th>Wert</th>
            <th>Vererbbar</th>
            <th>Elemente</th>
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
                  Bearbeiten
                </button>
                <button
                  type="button"
                  className="tree-row-action"
                  aria-label={`Definition ${definition.name} löschen`}
                  onClick={() => void remove(definition)}
                >
                  <Icon name="close" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {definitions.length === 0 && (
            <tr>
              <td colSpan={7}>Noch keine vordefinierten Properties.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
