// ElementExtras: the shared properties/tags/notes panel of the three
// element tabs (documents, assets, objects) — one component, no
// duplicated feature code (editor-style element side panel).
import { useCallback, useEffect, useState } from "react";

import {
  addElementNote,
  addElementSchedule,
  assignElementTag,
  deleteElementNote,
  deleteElementProperty,
  deleteElementSchedule,
  elementDependencies,
  elementExtras,
  listElementSchedules,
  listTags,
  setElementProperty,
  unassignElementTag,
  type ElementDependencies,
  type ElementKind,
  type ElementNote,
  type ElementProperty,
  type ElementSchedule,
  type Tag,
} from "../api/elements";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./shared/messages";
import { useOpenTab } from "./workspace/tabRoutes";
import { Icon } from "./ui/Icon";

export type ExtrasSection = "eigenschaften" | "tags" | "notizen" | "abhaengigkeiten" | "zeitplan";

interface Props {
  kind: ElementKind;
  id: number;
  section?: ExtrasSection;
}

export function ElementExtras({ kind, id, section: controlledSection }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [internalSection, setInternalSection] = useState<ExtrasSection>("eigenschaften");
  const section = controlledSection ?? internalSection;
  const [properties, setProperties] = useState<ElementProperty[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [notes, setNotes] = useState<ElementNote[]>([]);
  const [dependencies, setDependencies] = useState<ElementDependencies | null>(null);
  const [schedules, setSchedules] = useState<ElementSchedule[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void elementExtras(kind, id)
      .then((snapshot) => {
        setProperties(snapshot.properties);
        setTags(snapshot.tags);
        setNotes(snapshot.notes);
        setError(null);
      })
      .catch((err) => setError(messageOf(err)));
  }, [kind, id]);

  useEffect(load, [load]);

  const saveProperty = async (property: ElementProperty) => {
    setBusy(true);
    setError(null);
    try {
      await setElementProperty(csrfToken ?? "", kind, id, property);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const removeProperty = async (key: string) => {
    setBusy(true);
    setError(null);
    try {
      await deleteElementProperty(csrfToken ?? "", kind, id, key);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleTag = async (tag: Tag, assigned: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (assigned) {
        await unassignElementTag(csrfToken ?? "", kind, id, tag.id);
      } else {
        await assignElementTag(csrfToken ?? "", kind, id, tag.id);
      }
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (title: string, description: string) => {
    setBusy(true);
    setError(null);
    try {
      await addElementNote(csrfToken ?? "", kind, id, { title, description });
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const removeNote = async (noteId: number) => {
    setBusy(true);
    setError(null);
    try {
      await deleteElementNote(csrfToken ?? "", kind, id, noteId);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const loadAllTags = useCallback(() => {
    void listTags()
      .then(setAllTags)
      .catch((err) => setError(messageOf(err)));
  }, []);

  const loadDependencies = useCallback(() => {
    void elementDependencies(kind, id)
      .then(setDependencies)
      .catch((err) => setError(messageOf(err)));
  }, [kind, id]);

  const loadSchedules = useCallback(() => {
    void listElementSchedules(kind, id)
      .then(setSchedules)
      .catch((err) => setError(messageOf(err)));
  }, [kind, id]);

  useEffect(() => {
    if (section === "tags") {
      loadAllTags();
    } else if (section === "abhaengigkeiten") {
      loadDependencies();
    } else if (section === "zeitplan") {
      loadSchedules();
    }
  }, [section, loadAllTags, loadDependencies, loadSchedules]);

  // openDependency jumps to the referenced element tab (editor-style
  // "locate in tree/editor").
  const openDependency = (targetKind: ElementKind, targetId: number) => {
    const kindTitles: Record<ElementKind, string> = {
      document: "Seite",
      asset: "Asset",
      object: "Objekt",
    };
    openTab({ kind: targetKind, title: `${kindTitles[targetKind]} ${targetId}`, ref: targetId });
  };

  return (
    <section className={`element-extras${controlledSection ? " element-extras-controlled" : ""}`}>
      {!controlledSection && (
        <nav className="extras-subnav" role="tablist" aria-label="Elementdetails">
          <button type="button" role="tab" aria-selected={section === "eigenschaften"} className={section === "eigenschaften" ? "subnav-active" : ""} onClick={() => setInternalSection("eigenschaften")}>
            Eigenschaften
          </button>
          <button type="button" role="tab" aria-selected={section === "tags"} className={section === "tags" ? "subnav-active" : ""} onClick={() => setInternalSection("tags")}>
            Tags
          </button>
          <button type="button" role="tab" aria-selected={section === "notizen"} className={section === "notizen" ? "subnav-active" : ""} onClick={() => setInternalSection("notizen")}>
            Notizen
          </button>
          <button type="button" role="tab" aria-selected={section === "abhaengigkeiten"} className={section === "abhaengigkeiten" ? "subnav-active" : ""} onClick={() => setInternalSection("abhaengigkeiten")}>
            Abhängigkeiten
          </button>
          {(kind === "document" || kind === "object") && (
            <button type="button" role="tab" aria-selected={section === "zeitplan"} className={section === "zeitplan" ? "subnav-active" : ""} onClick={() => setInternalSection("zeitplan")}>
              Zeitplan
            </button>
          )}
        </nav>
      )}
      {error && <p role="alert">{error}</p>}
      {section === "eigenschaften" && (
        <PropertyList properties={properties} busy={busy} onSave={saveProperty} onRemove={removeProperty} />
      )}
      {section === "tags" && (
        <TagList tags={allTags.length > 0 ? allTags : tags} assigned={tags} busy={busy} onToggle={toggleTag} />
      )}
      {section === "notizen" && <NoteList notes={notes} busy={busy} onAdd={addNote} onRemove={removeNote} />}
      {section === "abhaengigkeiten" && <DependencyView dependencies={dependencies} onOpen={openDependency} />}
      {section === "zeitplan" && (
        <ScheduleView
          kind={kind}
          id={id}
          schedules={schedules}
          onReload={loadSchedules}
        />
      )}
    </section>
  );
}

// ScheduleView plans publish/unpublish actions (editor-style
// schedules tab): pending and executed rows with the dispatcher result.
function ScheduleView({
  kind,
  id,
  schedules,
  onReload,
}: {
  kind: ElementKind;
  id: number;
  schedules: ElementSchedule[];
  onReload: () => void;
}) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [action, setAction] = useState<"publish" | "unpublish">("publish");
  const [when, setWhen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!when) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addElementSchedule(csrfToken ?? "", kind, id, {
        action,
        scheduled_at: new Date(when).toISOString(),
      });
      setWhen("");
      onReload();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (scheduleId: number) => {
    setBusy(true);
    setError(null);
    try {
      await deleteElementSchedule(csrfToken ?? "", kind, id, scheduleId);
      onReload();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="extras-schedules">
      <div className="extras-note-composer">
        <select value={action} onChange={(event) => setAction(event.target.value as "publish" | "unpublish")}>
          <option value="publish">Veröffentlichen</option>
          <option value="unpublish">Veröffentlichung beenden</option>
        </select>
        <input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} disabled={busy} />
        <button type="button" disabled={busy || !when} onClick={() => void add()}>
          Einplanen
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {schedules.map((schedule) => (
        <div key={schedule.id} className="extras-note">
          <div className="extras-note-head">
            <strong>{schedule.action === "publish" ? "Veröffentlichen" : "Veröffentlichung beenden"}</strong>
            <small>
              {new Date(schedule.scheduled_at).toLocaleString("de-DE")}
              {schedule.executed_at ? ` · ausgeführt ${new Date(schedule.executed_at).toLocaleString("de-DE")}` : " · ausstehend"}
            </small>
            {!schedule.executed_at && (
              <button type="button" className="extras-remove" disabled={busy} onClick={() => void remove(schedule.id)} aria-label="Zeitplan löschen">
                <Icon name="delete" />
              </button>
            )}
          </div>
          {schedule.error && <p role="alert">{schedule.error}</p>}
        </div>
      ))}
      {schedules.length === 0 && <p className="hint">Keine geplanten Aktionen.</p>}
      <p className="hint">
        Der Server führt geplante Aktionen alle 30 Sekunden aus; der Zeitpunkt ist serverseitig (UTC) zu verstehen.
      </p>
    </div>
  );
}

// DependencyView lists requires / required-by with clickable targets.
function DependencyView({
  dependencies,
  onOpen,
}: {
  dependencies: ElementDependencies | null;
  onOpen: (kind: ElementKind, id: number) => void;
}) {
  if (dependencies === null) {
    return <p className="hint">Lade Abhängigkeiten …</p>;
  }
  const label = (kind: string) => (kind === "document" ? "Dokument" : kind === "asset" ? "Asset" : "Objekt");
  return (
    <div className="extras-dependencies">
      <h4>Dieses Element benötigt</h4>
      {dependencies.requires.length === 0 && <p className="hint">Keine Abhängigkeiten.</p>}
      {dependencies.requires.map((edge) => (
        <button
          key={`${edge.kind}-${edge.target_kind}-${edge.target_id}-${edge.field_name ?? ""}`}
          type="button"
          className="dependency-row"
          onClick={() => onOpen(edge.target_kind, edge.target_id)}
        >
          {label(edge.target_kind)} {edge.target_id} · {edge.target_path || `#${edge.target_id}`}
          {edge.field_name && <span className="tree-hint"> ({edge.field_name})</span>}
        </button>
      ))}
      <h4>Wird benötigt von</h4>
      {dependencies.required_by.length === 0 && <p className="hint">Keine Verweise auf dieses Element.</p>}
      {dependencies.required_by.map((edge) => (
        <button
          key={`${edge.kind}-${edge.target_kind}-${edge.target_id}-${edge.field_name ?? ""}`}
          type="button"
          className="dependency-row"
          onClick={() => onOpen(edge.target_kind, edge.target_id)}
        >
          {label(edge.target_kind)} {edge.target_id} · {edge.target_path || `#${edge.target_id}`}
          {edge.field_name && <span className="tree-hint"> ({edge.field_name})</span>}
        </button>
      ))}
    </div>
  );
}

// PropertyList shows the resolved properties: inherited ones are
// read-only (they carry the source path), own ones are editable.
function PropertyList({
  properties,
  busy,
  onSave,
  onRemove,
}: {
  properties: ElementProperty[];
  busy: boolean;
  onSave: (property: ElementProperty) => Promise<void>;
  onRemove: (key: string) => Promise<void>;
}) {
  const [draftKey, setDraftKey] = useState("");
  const [draftType, setDraftType] = useState("text");
  const [draftData, setDraftData] = useState("");
  const [draftInheritable, setDraftInheritable] = useState(false);

  const submitDraft = () => {
    if (!draftKey.trim()) {
      return;
    }
    void onSave({ key: draftKey.trim(), type: draftType, data: draftData, inheritable: draftInheritable, inherited: false }).then(() => {
      setDraftKey("");
      setDraftType("text");
      setDraftData("");
      setDraftInheritable(false);
    });
  };

  return (
    <div className="extras-properties">
      {properties.map((property) => (
        <div key={property.key} className={`extras-property ${property.inherited ? "extras-inherited" : ""}`}>
          <span className="extras-key">
            {property.key}
            {property.inheritable && <span title="Vererbt an Unterordner" aria-label="Vererbt an Unterordner"><Icon name="arrow_downward" aria-hidden /></span>}
            {property.inherited && <span title={`Geerbt von ${property.source_path}`} aria-label={`Geerbt von ${property.source_path}`}><Icon name="north_west" aria-hidden /></span>}
          </span>
          {property.inherited ? (
            <span className="extras-value">{property.data}</span>
          ) : (
            <input
              defaultValue={property.data}
              onBlur={(event) => {
                if (event.target.value !== property.data) {
                  void onSave({ ...property, data: event.target.value });
                }
              }}
              disabled={busy}
            />
          )}
          {!property.inherited && (
            <button type="button" className="extras-remove" disabled={busy} onClick={() => void onRemove(property.key)} aria-label={`${property.key} entfernen`}>
              <Icon name="delete" />
            </button>
          )}
        </div>
      ))}
      <div className="extras-property extras-draft">
        <input placeholder="Schlüssel" value={draftKey} onChange={(event) => setDraftKey(event.target.value)} disabled={busy} />
        <select value={draftType} onChange={(event) => setDraftType(event.target.value)} disabled={busy} aria-label="Typ">
          <option value="text">Text</option>
          <option value="int">Zahl</option>
          <option value="bool">Ja/Nein</option>
        </select>
        <input
          placeholder="Wert"
          value={draftData}
          onChange={(event) => setDraftData(event.target.value)}
          disabled={busy}
          type={draftType === "int" ? "number" : draftType === "bool" ? undefined : "text"}
        />
        <label className="extras-inherit-check">
          <input type="checkbox" checked={draftInheritable} onChange={(event) => setDraftInheritable(event.target.checked)} disabled={busy} />
          vererben
        </label>
        <button type="button" className="extras-add" disabled={busy || !draftKey.trim()} onClick={() => void submitDraft()}>
          <Icon name="add" />
        </button>
      </div>
      {properties.length === 0 && <p className="hint">Noch keine Eigenschaften.</p>}
    </div>
  );
}

// TagList shows the tag tree flattened with the assignment state.
function TagList({
  tags,
  assigned,
  busy,
  onToggle,
}: {
  tags: Tag[];
  assigned: Tag[];
  busy: boolean;
  onToggle: (tag: Tag, assigned: boolean) => Promise<void>;
}) {
  const assignedIDs = new Set(assigned.map((tag) => tag.id));
  return (
    <div className="extras-tags">
      {tags.map((tag) => (
        <label key={tag.id} className="extras-tag">
          <input type="checkbox" checked={assignedIDs.has(tag.id)} disabled={busy} onChange={() => void onToggle(tag, assignedIDs.has(tag.id))} />
          {tag.parent_id ? `↳ ${tag.name}` : tag.name}
        </label>
      ))}
      {tags.length === 0 && <p className="hint">Noch keine Tags (Verwaltung → Tags).</p>}
    </div>
  );
}

// NoteList shows the notes with an inline composer.
function NoteList({
  notes,
  busy,
  onAdd,
  onRemove,
}: {
  notes: ElementNote[];
  busy: boolean;
  onAdd: (title: string, description: string) => Promise<void>;
  onRemove: (noteId: number) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const submit = () => {
    if (!title.trim() && !description.trim()) {
      return;
    }
    void onAdd(title.trim() || description.trim().slice(0, 40), description).then(() => {
      setTitle("");
      setDescription("");
    });
  };

  return (
    <div className="extras-notes">
      <div className="extras-note-composer">
        <input placeholder="Titel" value={title} onChange={(event) => setTitle(event.target.value)} disabled={busy} />
        <textarea placeholder="Beschreibung" value={description} onChange={(event) => setDescription(event.target.value)} disabled={busy} />
        <button type="button" disabled={busy || (!title.trim() && !description.trim())} onClick={submit}>
          Notiz hinzufügen
        </button>
      </div>
      {notes.map((note) => (
        <div key={note.id} className="extras-note">
          <div className="extras-note-head">
            <strong>{note.title || note.type}</strong>
            <small>{new Date(note.created_at).toLocaleString("de-DE")} · {note.username || "system"}</small>
            <button type="button" className="extras-remove" disabled={busy} onClick={() => void onRemove(note.id)} aria-label="Notiz löschen">
              <Icon name="delete" />
            </button>
          </div>
          {note.description && <p>{note.description}</p>}
        </div>
      ))}
      {notes.length === 0 && <p className="hint">Noch keine Notizen.</p>}
    </div>
  );
}
