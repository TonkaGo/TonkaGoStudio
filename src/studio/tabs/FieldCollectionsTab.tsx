import { useEffect, useState } from "react";

import {
  createFieldCollection,
  deleteFieldCollection,
  listFieldCollections,
  updateFieldCollection,
  type FieldCollectionField,
} from "../../api/fieldcollections";
import { listFieldTypes } from "../../api/endpoints";
import { useAuthStore } from "../auth/authStore";
import { messageOf } from "./messages";
import { notifyTreeChanged } from "../tree/SidebarSection";
import { useOpenTab } from "../workspace/tabRoutes";
import { useTabsStore } from "../workspace/tabsStore";

interface Props {
  collectionKey: string;
}

function emptyDraft(): { key: string; title: string; fields: FieldCollectionField[] } {
  return { key: "", title: "", fields: [{ name: "", type: "input" }] };
}

export function FieldCollectionsTab({ collectionKey }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const forceClose = useTabsStore((state) => state.forceClose);
  const [draft, setDraft] = useState(emptyDraft());
  const [fieldTypes, setFieldTypes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isNew = collectionKey === "new";

  useEffect(() => {
    void listFieldTypes()
      .then((types) => setFieldTypes(types.map((type) => type.name)))
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setDraft(emptyDraft());
    if (!collectionKey || isNew) {
      return;
    }
    void listFieldCollections()
      .then((collections) => {
        const collection = collections.find((item) => item.key === collectionKey);
        if (!collection) {
          setError(`Feldsammlung „${collectionKey}“ wurde nicht gefunden.`);
          return;
        }
        setDraft({
          key: collection.key,
          title: collection.title,
          fields: [...collection.fields.fields],
        });
      })
      .catch((err) => setError(messageOf(err)));
  }, [collectionKey, isNew]);

  const patchField = (index: number, patch: Partial<FieldCollectionField>) => {
    setDraft((current) => ({
      ...current,
      fields: current.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    }));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const cleaned = {
      key: draft.key,
      title: draft.title,
      fields: { fields: draft.fields.filter((field) => field.name.trim() !== "") },
    };
    try {
      if (isNew) {
        const created = await createFieldCollection(csrfToken ?? "", cleaned);
        notifyTreeChanged();
        openTab({ kind: "fieldcollections", title: created.title || created.key, ref: created.key });
        forceClose(activeKey);
      } else {
        const updated = await updateFieldCollection(csrfToken ?? "", collectionKey, {
          title: cleaned.title,
          fields: cleaned.fields,
        });
        notifyTreeChanged();
        openTab({
          kind: "fieldcollections",
          title: updated.title || updated.key,
          ref: updated.key,
        });
        setNotice("Feldsammlung gespeichert.");
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Feldsammlung „${collectionKey}“ löschen? Objekte mit Einträgen dieses Typs speichern dann nicht mehr.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteFieldCollection(csrfToken ?? "", collectionKey);
      notifyTreeChanged();
      openTab({ kind: "fieldcollections", title: "Feldsammlungen", ref: "" });
      forceClose(activeKey);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  if (!collectionKey) {
    return (
      <div className="fieldcollections-tab">
        <h2>Feldsammlungen</h2>
        <p>Wähle links eine Feldsammlung aus oder lege eine neue an.</p>
      </div>
    );
  }

  return (
    <div className="fieldcollections-tab">
      <h2>{isNew ? "Neue Feldsammlung" : `Feldsammlung: ${draft.title || collectionKey}`}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <div className="fieldcollection-form">
        <label>
          Key (Identifier, unveränderlich)
          <input
            value={draft.key}
            disabled={!isNew}
            onChange={(event) => setDraft({ ...draft, key: event.target.value })}
          />
        </label>
        <label>
          Titel
          <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        </label>
        <h3>Felder</h3>
        {draft.fields.map((field, index) => (
          <div key={index} className="field-row">
            <input
              placeholder="Name"
              value={field.name}
              onChange={(event) => patchField(index, { name: event.target.value })}
            />
            <select value={field.type} onChange={(event) => patchField(index, { type: event.target.value })}>
              {fieldTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={field.required ?? false}
                onChange={(event) => patchField(index, { required: event.target.checked })}
              />
              Pflicht
            </label>
            <input
              placeholder="Optionen (Komma)"
              value={(field.options ?? []).join(", ")}
              onChange={(event) =>
                patchField(index, {
                  options: event.target.value.split(",").map((part) => part.trim()).filter(Boolean),
                })
              }
            />
            <input
              placeholder="Klassen (Komma)"
              value={(field.allowed_classes ?? []).join(", ")}
              onChange={(event) =>
                patchField(index, {
                  allowed_classes: event.target.value.split(",").map((part) => part.trim()).filter(Boolean),
                })
              }
            />
            <button
              type="button"
              className="tree-row-action"
              aria-label="Feld entfernen"
              onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, i) => i !== index) })}
            >
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setDraft({ ...draft, fields: [...draft.fields, { name: "", type: "input" }] })}
        >
          + Feld
        </button>
        <div className="actions">
          <button type="button" disabled={busy} onClick={() => void save()}>
            {busy ? "Speichern …" : "Speichern"}
          </button>
          {!isNew && (
            <button type="button" disabled={busy} onClick={() => void remove()}>
              Löschen
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
