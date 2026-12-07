// Object tab of the TonkaGo-Studio: create (ref 0) or edit an object with
// a form generated from the class definition, versioned saving, publish
// actions and the version history with restore.
import { useEffect, useMemo, useState } from "react";

import * as api from "../../api/endpoints";
import { listFieldCollections, type FieldCollection } from "../../api/fieldcollections";
import { listLanguages } from "../../api/languages";
import type { ClassDefinition, ClassField, ObjectDetail, ObjectNode, Version } from "../../api/types";
import { useAuthStore } from "../auth/authStore";
import { useOpenTab } from "../workspace/tabRoutes";
import { useTabsStore } from "../workspace/tabsStore";
import { messageOf } from "./messages";
import { WorkflowStatus } from "./WorkflowStatus";
import { useEditLock } from "../useEditLock";
import { EditLockBanner } from "../EditLockBanner";
import { ElementExtras } from "../ElementExtras";

interface Props {
  objectId: number; // 0 creates a new object
}

interface FormState {
  key: string;
  kind: "folder" | "object";
  className: string;
  parent: string;
  data: Record<string, string>; // field name -> raw input (non-localized)
}

// Localized fields hold one raw input per language code.
type LocalizedData = Record<string, Record<string, string>>;

export function ObjectTab({ objectId }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);
  const editLock = useEditLock("object", objectId);

  const [state, setState] = useState<FormState>({
    key: "",
    kind: "object",
    className: "",
    parent: "",
    data: {},
  });
  const [detail, setDetail] = useState<ObjectDetail | null>(null);
  const [folders, setFolders] = useState<{ id: number; path: string }[]>([]);
  const [classNames, setClassNames] = useState<string[]>([]);
  const [collections, setCollections] = useState<FieldCollection[]>([]);
  const [languages, setLanguages] = useState<{ code: string; name: string; is_default: boolean }[]>([]);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("");
  const [localizedData, setLocalizedData] = useState<LocalizedData>({});
  const [baseVersion, setBaseVersion] = useState(0);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .listClasses()
      .then((classes) => setClassNames(classes.map((cls) => cls.name)))
      .catch((err) => setError(messageOf(err)));
    // Field collections drive the 'fieldcollection' entry editors.
    void listFieldCollections()
      .then(setCollections)
      .catch(() => setCollections([]));
    // Folder list for the parent selector (loaded once; refresh happens
    // when the tab is reopened).
    const collectFolders = async () => {
      const roots = await api.listRoots();
      const found: { id: number; path: string }[] = [];
      const walk = async (nodes: ObjectNode[]) => {
        for (const node of nodes) {
          if (node.type === "folder") {
            found.push({ id: node.id, path: node.path });
            walk(await api.listChildren(node.id));
          }
        }
      };
      await walk(roots);
      setFolders(found);
    };
    void collectFolders().catch(() => {
      // The tree still works; the selector just stays empty.
    });
    void listLanguages()
      .then((loaded) => {
        const active = loaded.filter((language) => language.active);
        setLanguages(active);
        const preferred = active.find((language) => language.is_default) ?? active[0];
        if (preferred) {
          setSelectedLanguage((current) => current || preferred.code);
        }
      })
      .catch(() => {
        // Without configured languages localized fields fall back to "de".
        setSelectedLanguage((current) => current || "de");
      });
  }, []);

  useEffect(() => {
    if (objectId === 0) {
      return;
    }
    void api
      .getObject(objectId)
      .then((loaded) => {
        setDetail(loaded);
        const object = loaded.object;
        const latest = loaded.versions[0];
        setBaseVersion(latest ? latest.number : 0);
        setPublished(object.published);
        setState({
          key: object.key,
          kind: object.type,
          className: loaded.class_name ?? "",
          parent: object.parent_id ? String(object.parent_id) : "",
          data: flattenData(loaded.class_definition, object.data),
        });
        setLocalizedData(flattenLocalized(loaded.class_definition, object.data));
      })
      .catch((err) => setError(messageOf(err)));
  }, [objectId]);

  const definition = detail?.class_definition ?? null;

  const update = (patch: Partial<FormState>) => {
    setState((current) => ({ ...current, ...patch }));
    setDirty(activeKey, true);
  };

  const setField = (field: ClassField, value: string) => {
    setState((current) => ({
      ...current,
      data: { ...current.data, [field.name]: value },
    }));
    setDirty(activeKey, true);
  };

  const buildData = (): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    if (!definition) {
      return result;
    }
    for (const field of definition.fields) {
      if (field.localized) {
        // Merge: other languages keep their values, the selected one is
        // replaced by the current input.
        const existing = localizedData[field.name] ?? {};
        result[field.name] = { ...existing, [selectedLanguage]: state.data[field.name] ?? "" };
        continue;
      }
      const raw = state.data[field.name] ?? "";
      result[field.name] = parseFieldValue(field, raw);
    }
    return result;
  };

  // setLocalizedField updates one language of one localized field.
  const setLocalizedField = (field: ClassField, language: string, value: string) => {
    setLocalizedData((current) => ({
      ...current,
      [field.name]: { ...(current[field.name] ?? {}), [language]: value },
    }));
    setDirty(activeKey, true);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (objectId === 0) {
        const created = await api.createObject(csrfToken ?? "", {
          kind: state.kind,
          key: state.key,
          parent_id: state.parent ? Number(state.parent) : null,
          class: state.kind === "object" ? state.className : undefined,
          data: state.kind === "object" ? buildData() : undefined,
        });
        setDirty(activeKey, false);
        forceClose(activeKey);
        openObjectTab(created.id, created.path);
        // Tell the trees to reload so the new node appears.
        window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
        return;
      }
      const result = await api.saveObject(csrfToken ?? "", objectId, buildData(), baseVersion);
      setNotice(
        result.skipped_duplicate
          ? "Keine Änderungen – keine neue Version nötig."
          : `Version ${result.version} gespeichert.`,
      );
      const refreshed = await api.getObject(objectId);
      setDetail(refreshed);
      setBaseVersion(refreshed.versions[0]?.number ?? 0);
      setPublished(refreshed.object.published);
      setDirty(activeKey, false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const publish = async (action: "publish" | "unpublish") => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result =
        action === "publish"
          ? await api.publishObject(csrfToken ?? "", objectId, baseVersion)
          : await api.unpublishObject(csrfToken ?? "", objectId, baseVersion);
      setNotice(
        action === "publish"
          ? `Veröffentlicht (Version ${result.version}).`
          : `Zurückgezogen (Version ${result.version}).`,
      );
      const refreshed = await api.getObject(objectId);
      setDetail(refreshed);
      setBaseVersion(refreshed.versions[0]?.number ?? 0);
      setPublished(refreshed.object.published);
      // Publish state changes matter for the tree markers.
      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (version: Version) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.restoreObject(csrfToken ?? "", objectId, version.number);
      setNotice(`Version ${version.number} wiederhergestellt (Version ${result.version}).`);
      const refreshed = await api.getObject(objectId);
      setDetail(refreshed);
      setBaseVersion(refreshed.versions[0]?.number ?? 0);
      setPublished(refreshed.object.published);
      setState((current) => ({
        ...current,
        data: flattenData(refreshed.class_definition, refreshed.object.data),
      }));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteObject(csrfToken ?? "", objectId);
      setDirty(activeKey, false);
      forceClose(activeKey);
      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const openObjectTab = (id: number, path: string) => {
    openTab({ kind: "object", title: path, ref: id });
  };

  const isCreate = objectId === 0;
  const versions = detail?.versions ?? [];

  return (
    <div className="object-tab">
      <h2>{isCreate ? "Neuer Knoten" : detail?.object.path ?? "…"}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      {editLock.foreignHolder && <EditLockBanner holder={editLock.foreignHolder} onTakeover={editLock.takeover} />}
      {detail && published && <p className="ok">veröffentlicht</p>}
      {!isCreate && detail && <ElementExtras kind="object" id={detail.object.id} />}
      {!isCreate && detail && <WorkflowStatus kind="object" id={detail.object.id} />}

      {languages.length > 0 && (
        <div className="language-switcher">
          {languages.map((language) => (
            <button
              key={language.code}
              type="button"
              className={`language-chip ${language.code === selectedLanguage ? "chip-active" : ""}`}
              onClick={() => setSelectedLanguage(language.code)}
            >
              {language.code.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {isCreate && (
        <>
          <label>
            Typ
            <select value={state.kind} onChange={(event) => update({ kind: event.target.value as "folder" | "object" })}>
              <option value="folder">Ordner</option>
              <option value="object">Objekt</option>
            </select>
          </label>
          <label>
            Übergeordneter Ordner
            <select value={state.parent} onChange={(event) => update({ parent: event.target.value })}>
              <option value="">– Wurzel –</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.path}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {(!isCreate || state.kind === "object") && (
        <>
          {isCreate && (
            <label>
              Klasse
              <select value={state.className} onChange={(event) => update({ className: event.target.value })}>
                <option value="">– bitte wählen –</option>
                {classNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Schlüssel
            <input value={state.key} onChange={(event) => update({ key: event.target.value })} required />
          </label>
        </>
      )}

      {definition &&
        definition.fields.map((field) => (
          <FieldInput
            key={field.name}
            field={field}
            collections={collections}
            value={
              field.localized
                ? localizedData[field.name]?.[selectedLanguage] ?? ""
                : state.data[field.name] ?? ""
            }
            onChange={(changedField, value) => {
              if (changedField.localized) {
                setLocalizedField(changedField, selectedLanguage, value);
              } else {
                setField(changedField, value);
              }
            }}
          />
        ))}

      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void save()}>
          {isCreate ? "Anlegen" : "Speichern"}
        </button>
        {!isCreate && (
          <>
            <button type="button" disabled={busy} onClick={() => void publish("publish")}>
              Veröffentlichen
            </button>
            {published && (
              <button type="button" disabled={busy} onClick={() => void publish("unpublish")}>
                Zurückziehen
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void remove()}>
              Löschen
            </button>
          </>
        )}
      </div>

      {!isCreate && versions.length > 0 && (
        <>
          <h3>Versionen</h3>
          <table>
            <thead>
              <tr>
                <th>Nr.</th>
                <th>Art</th>
                <th>Erstellt</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {versions.map((version) => (
                <tr key={version.number}>
                  <td>{version.number}</td>
                  <td>{version.kind}</td>
                  <td>{new Date(version.created_at).toLocaleString("de-DE")}</td>
                  <td>
                    <button type="button" disabled={busy} onClick={() => void restore(version)}>
                      Wiederherstellen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

// --- field rendering helpers ---

// flattenData turns stored object data into raw inputs for the
// non-localized fields (localized fields live in localizedData).
function flattenData(definition: ClassDefinition | null, data: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!definition || typeof data !== "object" || data === null) {
    return result;
  }
  const stored = data as Record<string, unknown>;
  for (const field of definition.fields) {
    if (field.localized) {
      continue;
    }
    const value = stored[field.name];
    if (value === undefined || value === null) {
      result[field.name] = "";
      continue;
    }
    if (Array.isArray(value)) {
      // Field collections keep their structured shape as JSON.
      if (field.type === "fieldcollection") {
        result[field.name] = JSON.stringify(value);
        continue;
      }
      result[field.name] = value.map(String).join(", ");
      continue;
    }
    result[field.name] = String(value);
  }
  return result;
}

// flattenLocalized extracts the per-language raw inputs of localized
// fields (missing languages stay empty strings on access).
function flattenLocalized(definition: ClassDefinition | null, data: unknown): LocalizedData {
  const result: LocalizedData = {};
  if (!definition || typeof data !== "object" || data === null) {
    return result;
  }
  const stored = data as Record<string, unknown>;
  for (const field of definition.fields) {
    if (!field.localized) {
      continue;
    }
    const value = stored[field.name];
    if (value !== undefined && value !== null && typeof value === "object" && !Array.isArray(value)) {
      const languages = value as Record<string, unknown>;
      result[field.name] = Object.fromEntries(
        Object.entries(languages).map(([code, content]) => [code, String(content ?? "")]),
      );
    }
  }
  return result;
}

// parseFieldValue turns the raw input into the stored JSON shape.
function parseFieldValue(field: ClassField, raw: string): unknown {
  switch (field.type) {
    case "asset":
    case "relation":
      return raw === "" ? undefined : Number(raw);
    case "assets":
    case "relations":
      return raw === ""
        ? []
        : raw
            .split(",")
            .map((part) => Number(part.trim()))
            .filter((value) => Number.isFinite(value) && value > 0);
    case "checkbox":
      return raw === "true" || raw === "on" || raw === "1";
    case "number":
      return raw === "" ? undefined : Number(raw);
    case "fieldcollection":
      if (raw === "") {
        return [];
      }
      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    default:
      return raw;
  }
}

// FieldInput renders the editor for one field of the class definition.
function FieldInput({
  field,
  value,
  collections,
  onChange,
}: {
  field: ClassField;
  value: string;
  collections: FieldCollection[];
  onChange: (field: ClassField, value: string) => void;
}) {
  const id = `field-${field.name}`;
  const label = (
    <>
      {field.title?.trim() || field.name}
      {field.required && <span className="required">*</span>}
      {field.localized && <span className="hint"> (de)</span>}
    </>
  );

  let input;
  switch (field.type) {
    case "textarea":
    case "wysiwyg":
      input = (
        <textarea rows={4} id={id} value={value} onChange={(event) => onChange(field, event.target.value)} />
      );
      break;
    case "checkbox":
      input = (
        <select id={id} value={value} onChange={(event) => onChange(field, event.target.value)}>
          <option value="true">Ja</option>
          <option value="false">Nein</option>
        </select>
      );
      break;
    case "select":
      input = (
        <select id={id} value={value} onChange={(event) => onChange(field, event.target.value)}>
          <option value="">–</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
      break;
    case "multiselect": {
      const selected = useMemo(
        () => new Set(value.split(",").map((part) => part.trim()).filter(Boolean)),
        [value],
      );
      input = (
        <div className="multiselect">
          {(field.options ?? []).map((option) => (
            <label key={option} className="multiselect-option">
              <input
                type="checkbox"
                checked={selected.has(option)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) {
                    next.add(option);
                  } else {
                    next.delete(option);
                  }
                  onChange(field, Array.from(next).join(", "));
                }}
              />
              {option}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "date":
      input = <input type="date" id={id} value={value} onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "number":
      input = <input type="number" id={id} value={value} onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "fieldcollection": {
      let entries: { type: string; data: Record<string, unknown> }[] = [];
      try {
        entries = value ? (JSON.parse(value) as { type: string; data: Record<string, unknown> }[]) : [];
      } catch {
        entries = [];
      }
      input = (
        <CollectionEditor
          entries={entries}
          allowedKeys={field.options ?? []}
          collections={collections}
          onChange={(next) => onChange(field, JSON.stringify(next))}
        />
      );
      break;
    }
    default:
      input = <input id={id} value={value} onChange={(event) => onChange(field, event.target.value)} />;
  }

  return (
    <label
      htmlFor={id}
      className={`field ${field.width === "half" ? "field-half" : ""} ${field.width === "third" ? "field-third" : ""}`}
      title={field.tooltip?.trim() || undefined}
    >
      {label}
      {field.tooltip?.trim() && <small className="field-tooltip">{field.tooltip.trim()}</small>}
      {input}
    </label>
  );
}

// CollectionEditor edits the entries of a fieldcollection field
// (ReferenceCMS-style): one block per entry with the fields of the
// referenced collection definition; entries carry {type, data}.
function CollectionEditor({
  entries,
  allowedKeys,
  collections,
  onChange,
}: {
  entries: { type: string; data: Record<string, unknown> }[];
  allowedKeys: string[];
  collections: FieldCollection[];
  onChange: (next: { type: string; data: Record<string, unknown> }[]) => void;
}) {
  const [newKey, setNewKey] = useState(allowedKeys[0] ?? "");

  const patchEntry = (index: number, data: Record<string, unknown>) => {
    onChange(entries.map((entry, i) => (i === index ? { ...entry, data } : entry)));
  };

  const removeEntry = (index: number) => {
    onChange(entries.filter((_, i) => i !== index));
  };

  const addEntry = () => {
    if (!newKey) {
      return;
    }
    onChange([...entries, { type: newKey, data: {} }]);
  };

  const collectionOf = (key: string) => collections.find((candidate) => candidate.key === key);

  return (
    <div className="collection-editor">
      {entries.map((entry, index) => {
        const collection = collectionOf(entry.type);
        const entryFields = collection?.fields?.fields ?? [];
        return (
          <div key={index} className="collection-entry">
            <div className="collection-entry-head">
              <strong>{entry.type}</strong>
              {collection?.title && <span className="tree-hint"> {collection.title}</span>}
              <button type="button" className="tree-row-action" aria-label="Eintrag entfernen" onClick={() => removeEntry(index)}>
                ×
              </button>
            </div>
            {entryFields.map((entryField) => {
              const entryValue = entry.data[entryField.name];
              const stringValue = entryValue === undefined || entryValue === null ? "" : String(entryValue);
              const setEntryValue = (next: string) => {
                patchEntry(index, { ...entry.data, [entryField.name]: next });
              };
              const entryId = `entry-${index}-${entryField.name}`;
              if (entryField.type === "checkbox") {
                return (
                  <label key={entryField.name} className="checkbox" htmlFor={entryId}>
                    <input
                      id={entryId}
                      type="checkbox"
                      checked={stringValue === "true" || stringValue === "1"}
                      onChange={(event) => setEntryValue(event.target.checked ? "true" : "false")}
                    />
                    {entryField.name}
                    {entryField.required && <span className="required">*</span>}
                  </label>
                );
              }
              if (entryField.type === "select") {
                return (
                  <label key={entryField.name} className="field" htmlFor={entryId}>
                    {entryField.name}
                    {entryField.required && <span className="required">*</span>}
                    <select id={entryId} value={stringValue} onChange={(event) => setEntryValue(event.target.value)}>
                      <option value="">–</option>
                      {(entryField.options ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }
              if (entryField.type === "textarea" || entryField.type === "wysiwyg") {
                return (
                  <label key={entryField.name} className="field" htmlFor={entryId}>
                    {entryField.name}
                    {entryField.required && <span className="required">*</span>}
                    <textarea id={entryId} rows={3} value={stringValue} onChange={(event) => setEntryValue(event.target.value)} />
                  </label>
                );
              }
              return (
                <label key={entryField.name} className="field" htmlFor={entryId}>
                  {entryField.name}
                  {entryField.required && <span className="required">*</span>}
                  <input
                    id={entryId}
                    type={entryField.type === "number" ? "number" : entryField.type === "date" ? "date" : "text"}
                    value={stringValue}
                    onChange={(event) => setEntryValue(event.target.value)}
                  />
                </label>
              );
            })}
            {entryFields.length === 0 && (
              <p className="hint">Feldsammlung „{entry.type}" ist nicht (mehr) definiert.</p>
            )}
          </div>
        );
      })}
      {allowedKeys.length > 0 && (
        <div className="collection-add">
          <select value={newKey} onChange={(event) => setNewKey(event.target.value)}>
            {allowedKeys.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
          <button type="button" onClick={addEntry}>
            + Eintrag
          </button>
        </div>
      )}
      {entries.length === 0 && allowedKeys.length === 0 && (
        <p className="hint">Keine Feldsammlungen für dieses Feld definiert.</p>
      )}
    </div>
  );
}
