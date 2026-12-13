// ElementExtras: the shared properties/tags/notes panel of the three
// element tabs (documents, assets, objects) — one component, no
// duplicated feature code (editor-style element side panel).
import { useT } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  addElementNote,
  addElementSchedule,
  updateElementSchedule,
  assignElementTag,
  assignTagsToChildren,
  deleteElementNote,
  deleteElementProperty,
  deleteElementSchedule,
  elementDependencies,
  elementExtras,
  listElementSchedules,
  listPredefinedForElement,
  listTags,
  setElementProperty,
  unassignElementTag,
  type DependencyEdge,
  type ElementDependencies,
  type ElementKind,
  type ElementNote,
  type ElementProperty,
  type ElementSchedule,
  type PredefinedProperty,
  type Tag,
} from "../api/elements";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./shared/messages";
import { useOpenTab } from "./workspace/tabRoutes";
import { Icon } from "./ui/Icon";
import { propertyTypeLabelKey } from "./features/elements/PropertyValueEditor";
import { PropertiesTable, PROPERTY_TYPES } from "./features/elements/PropertiesTable";
import { pushErrorToast, useToastStore } from "./ui/toastStore";
import { Modal } from "./ui/Modal";
import { StudioField, StudioInput } from "./ui/StudioFormElements";
import { DateTimePicker } from "./ui/DateTimePicker";
import { StudioSelect, type StudioSelectOption } from "./ui/StudioSelect";
import { StudioSwitch } from "./ui/StudioFormElements";
import { listDocumentVersions } from "../api/documents";
import { getObject } from "../api/endpoints";

export type ExtrasSection = "eigenschaften" | "tags" | "notizen" | "abhaengigkeiten" | "zeitplan";

interface Props {
  kind: ElementKind;
  id: number;
  section?: ExtrasSection;
  /** Reports staged (unsaved) property changes to the owning tab so
   *  the page dirty flag (`*`, close warning) covers properties
   *  exactly like editables — no separate save button. */
  onPropertiesDirtyChange?: (dirty: boolean) => void;
  /** Ref registration: the owning tab's Save flushes staged
   *  property changes through this callback. */
  propertiesSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}

export function ElementExtras({ kind, id, section: controlledSection, onPropertiesDirtyChange, propertiesSaveRef }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [internalSection, setInternalSection] = useState<ExtrasSection>("eigenschaften");
  const section = controlledSection ?? internalSection;
  const [properties, setProperties] = useState<ElementProperty[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ElementNote[]>([]);
  const [dependencies, setDependencies] = useState<ElementDependencies | null>(null);
  const [schedules, setSchedules] = useState<ElementSchedule[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void elementExtras(kind, id)
      .then((snapshot) => {
        setProperties(snapshot.properties);
        setTags(snapshot.tags);
        setNotes(snapshot.notes);
       ;
      })
      .catch((err) => {
        pushErrorToast(t("extras.load_failed"), messageOf(err));
       ;
      });
  }, [kind, id, t]);

  useEffect(load, [load]);

  const saveProperty = async (property: ElementProperty) => {
    setBusy(true);
   ;
    try {
      await setElementProperty(csrfToken ?? "", kind, id, property);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const removeProperty = async (key: string) => {
    setBusy(true);
   ;
    try {
      await deleteElementProperty(csrfToken ?? "", kind, id, key);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const applyTagsToChildren = async (tagIDs: number[]) => {
    try {
      await assignTagsToChildren(csrfToken ?? "", kind, id, tagIDs);
      useToastStore.getState().push(t("tags.applied_children", { count: tagIDs.length }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const toggleTag = async (tag: Tag, assigned: boolean) => {
    setBusy(true);
   ;
    try {
      if (assigned) {
        await unassignElementTag(csrfToken ?? "", kind, id, tag.id);
      } else {
        await assignElementTag(csrfToken ?? "", kind, id, tag.id);
      }
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (title: string, description: string, type: string) => {
    setBusy(true);
   ;
    try {
      await addElementNote(csrfToken ?? "", kind, id, { title, description, type });
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const removeNote = async (noteId: number) => {
    setBusy(true);
   ;
    try {
      await deleteElementNote(csrfToken ?? "", kind, id, noteId);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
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
        <nav className="extras-subnav" role="tablist" aria-label={t("extras.details_aria")}>
          <button type="button" role="tab" aria-selected={section === "eigenschaften"} className={section === "eigenschaften" ? "subnav-active" : ""} onClick={() => setInternalSection("eigenschaften")}>
            {t("extras.properties")}
          </button>
          <button type="button" role="tab" aria-selected={section === "tags"} className={section === "tags" ? "subnav-active" : ""} onClick={() => setInternalSection("tags")}>
            {t("extras.tags")}
          </button>
          <button type="button" role="tab" aria-selected={section === "notizen"} className={section === "notizen" ? "subnav-active" : ""} onClick={() => setInternalSection("notizen")}>
            {t("extras.notes")}
          </button>
          <button type="button" role="tab" aria-selected={section === "abhaengigkeiten"} className={section === "abhaengigkeiten" ? "subnav-active" : ""} onClick={() => setInternalSection("abhaengigkeiten")}>
            {t("extras.dependencies")}
          </button>
          {(kind === "document" || kind === "object") && (
            <button type="button" role="tab" aria-selected={section === "zeitplan"} className={section === "zeitplan" ? "subnav-active" : ""} onClick={() => setInternalSection("zeitplan")}>
              {t("extras.schedule")}
            </button>
          )}
        </nav>
      )}
      {section === "eigenschaften" && (
        <PropertyList kind={kind} id={id} properties={properties} busy={busy} onSave={saveProperty} onRemove={removeProperty} onDirtyChange={onPropertiesDirtyChange} saveRef={propertiesSaveRef} />
      )}
      {section === "tags" && (
        <TagList
          tags={allTags.length > 0 ? allTags : tags}
          assigned={tags}
          busy={busy}
          onToggle={toggleTag}
          onApplyToChildren={applyTagsToChildren}
        />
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

// ScheduleView plans publish/unpublish actions (ReferenceCMS-style):
// toolbar with New + "Geplante Aufgaben speichern", a segment
// (Bevorstehend / Alle geplant) and a "Nur aktive" toggle above
// the table Datum & Uhrzeit | Aktion | Version | Aktiv | Löschen.
// Rows are staged like properties: nothing persists until Save.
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
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [versions, setVersions] = useState<StudioSelectOption[]>([]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (kind === "document") {
          const rows = await listDocumentVersions(id);
          if (!active) return;
          setVersions(rows.map((version) => ({
            value: String(version.number),
            label: `${version.number} | ${version.note ?? version.kind}`,
            description: new Date(version.created_at).toLocaleString("de-DE"),
          })));
        } else if (kind === "object") {
          const detail = await getObject(id);
          if (!active) return;
          setVersions((detail.versions ?? []).map((version) => ({
            value: String(version.number),
            label: `${version.number} | ${version.note ?? version.kind}`,
            description: new Date(version.created_at).toLocaleString("de-DE"),
          })));
        }
      } catch {
        if (active) setVersions([]);
      }
    };
    void load();
    return () => { active = false; };
  }, [kind, id]);

  const [viewMode, setViewMode] = useState<"pending" | "all">("pending");
  const [onlyActive, setOnlyActive] = useState(false);
  const [staged, setStaged] = useState<ElementSchedule[] | null>(null);
  const [removedIDs, setRemovedIDs] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const rows = staged ?? schedules;
  const visible = rows.filter((schedule) => !schedule.executed_at && !(onlyActive && schedule.executed_at));
  const archived = rows.filter((schedule) => Boolean(schedule.executed_at));
  const showArchive = viewMode === "all";
  const stagedCount =
    rows.filter((schedule) => {
      if (schedule.id < 0) return true;
      if (schedule.executed_at) return false;
      const original = schedules.find((candidate) => candidate.id === schedule.id);
      return (
        original !== undefined &&
        (original.action !== schedule.action ||
          original.scheduled_at !== schedule.scheduled_at ||
          (original.version_number ?? undefined) !== (schedule.version_number ?? undefined))
      );
    }).length + removedIDs.length;

  const addRow = () => {
    const draft: ElementSchedule = {
      id: -Date.now(),
      element_kind: kind,
      element_id: id,
      action: "publish",
      scheduled_at: new Date().toISOString(),
      version_number: undefined,
      created_at: new Date().toISOString(),
    };
    setStaged((current) => [...(current ?? schedules), draft]);
  };

  const patchRow = (rowID: number, patch: Partial<ElementSchedule>) => {
    setStaged((current) =>
      (current ?? schedules).map((schedule) =>
        schedule.id === rowID ? { ...schedule, ...patch } : schedule,
      ),
    );
  };

  const removeRow = (rowID: number) => {
    setStaged((current) => (current ?? schedules).filter((schedule) => schedule.id !== rowID));
    if (rowID > 0) {
      setRemovedIDs((current) => (current.includes(rowID) ? current : [...current, rowID]));
    }
  };

  const saveAll = async () => {
    const missingVersion = rows.some(
      (schedule) => schedule.action === "publish_version" && !schedule.version_number,
    );
    if (missingVersion) {
      pushErrorToast(t("schedule.version_required"));
      return;
    }
    setSaving(true);
    try {
      for (const rowID of removedIDs) {
        await deleteElementSchedule(csrfToken ?? "", kind, id, rowID);
      }
      for (const row of rows) {
        if (row.id < 0) {
          await addElementSchedule(csrfToken ?? "", kind, id, {
            action: row.action,
            scheduled_at: row.scheduled_at,
            version_number: row.version_number,
          });
        } else if (!row.executed_at) {
          const original = schedules.find((schedule) => schedule.id === row.id);
          if (
            original &&
            (original.action !== row.action ||
              original.scheduled_at !== row.scheduled_at ||
              (original.version_number ?? undefined) !== (row.version_number ?? undefined))
          ) {
            await updateElementSchedule(csrfToken ?? "", kind, id, row.id, {
              action: row.action,
              scheduled_at: row.scheduled_at,
              version_number: row.version_number,
            });
          }
        }
      }
      setStaged(null);
      setRemovedIDs([]);
      onReload();
      useToastStore.getState().push(t("schedule.saved"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteArchived = async (scheduleID: number) => {
    setSaving(true);
    try {
      await deleteElementSchedule(csrfToken ?? "", kind, id, scheduleID);
      onReload();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const clearArchive = async () => {
    setSaving(true);
    try {
      for (const schedule of archived) {
        await deleteElementSchedule(csrfToken ?? "", kind, id, schedule.id);
      }
      onReload();
      useToastStore.getState().push(t("schedule.archive_cleared"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setStaged(null);
    setRemovedIDs([]);
  };

  return (
    <div className="extras-schedules">
      <div className="schedule-toolbar">
        <button type="button" disabled={saving} onClick={addRow}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        <button type="button" className="primary" disabled={saving} onClick={() => void saveAll()}>
          {t("schedule.save_tasks")}
        </button>
        <span className="schedule-spacer" />
        <span className="schedule-only-active">
          {t("schedule.only_active")}
          <StudioSwitch checked={onlyActive} onChange={setOnlyActive} ariaLabel={t("schedule.only_active")} />
        </span>
      </div>
      <div className="schedule-segment" role="tablist" aria-label={t("schedule.title")}>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === "pending"}
          className={viewMode === "pending" ? "is-active" : ""}
          onClick={() => setViewMode("pending")}
        >
          {t("schedule.pending")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === "all"}
          className={viewMode === "all" ? "is-active" : ""}
          onClick={() => setViewMode("all")}
        >
          {t("schedule.all_planned")}
        </button>
      </div>
      <DateTimeHint />
      <table className="grid-table schedule-table">
        <thead>
          <tr>
            <th>{t("schedule.datetime_column")}</th>
            <th>{t("schedule.action_column")}</th>
            <th>{t("schedule.version_column")}</th>
            <th>{t("schedule.active_column")}</th>
            <th>{t("schedule.delete_column")}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((schedule) => {
            const isNew = schedule.id < 0;
            const executed = Boolean(schedule.executed_at);
            return (
              <tr key={schedule.id}>
                <td>
                  <DateTimePicker
                    mode="datetime"
                    value={toLocalInput(schedule.scheduled_at)}
                    disabled={saving}
                    onChange={(value) => patchRow(schedule.id, { scheduled_at: value ? new Date(value).toISOString() : schedule.scheduled_at })}
                  />
                  <small> · {executed ? t("schedule.executed_at", { time: new Date(schedule.executed_at as string).toLocaleString("de-DE") }) : t("schedule.pending")}</small>
                </td>
                <td>
                  <StudioSelect
                    value={schedule.action}
                    disabled={saving}
                    ariaLabel={t("schedule.action_column")}
                    options={[
                      { value: "publish", label: t("schedule.publish") },
                      { value: "unpublish", label: t("schedule.unpublish") },
                      { value: "delete", label: t("schedule.delete_action") },
                      { value: "publish_version", label: t("schedule.publish_version") },
                    ]}
                    onChange={(next) => patchRow(schedule.id, { action: next as ElementSchedule["action"] })}
                  />
                </td>
                <td>
                  {!executed ? (
                    <StudioSelect
                      required={schedule.action === "publish_version"}
                      value={schedule.version_number ? String(schedule.version_number) : ""}
                      placeholder={t("schedule.latest_version")}
                      disabled={saving}
                      ariaLabel={t("schedule.version_column")}
                      options={[
                        { value: "", label: t("schedule.latest_version") },
                        ...versions,
                      ]}
                      onChange={(next) =>
                        patchRow(schedule.id, { version_number: next ? Number(next) : undefined })
                      }
                    />
                  ) : schedule.version_number ? (
                    <span>{schedule.version_number}</span>
                  ) : (
                    <span>{schedule.user_id ? `#${schedule.user_id}` : t("schedule.version_system")}</span>
                  )}
                </td>
                <td>
                  {isNew ? (
                    <StudioSwitch checked ariaLabel={t("schedule.active_column")} onChange={() => undefined} />
                  ) : (
                    <input type="checkbox" checked={!executed} disabled aria-label={t("schedule.active_column")} />
                  )}
                </td>
                <td>
                  {!executed && (
                    <button
                      type="button"
                      className="extras-remove"
                      disabled={saving}
                      aria-label={t("schedule.delete")}
                      onClick={() => removeRow(schedule.id)}
                    >
                      <Icon name="delete" aria-hidden />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {visible.length === 0 && (
            <tr>
              <td colSpan={5} className="grid-empty">
                {t("schedule.none")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {showArchive && (
        <div className="schedule-archive">
          <div className="schedule-archive-head">
            <strong>{t("schedule.archived")}</strong>
            <button type="button" disabled={saving || archived.length === 0} onClick={() => void clearArchive()}>
              <Icon name="delete" aria-hidden /> {t("schedule.clear_archive")}
            </button>
          </div>
          <table className="grid-table schedule-table schedule-archive-table">
            <thead>
              <tr>
                <th>{t("schedule.datetime_column")}</th>
                <th>{t("schedule.action_column")}</th>
                <th>{t("schedule.version_column")}</th>
                <th>{t("schedule.active_column")}</th>
                <th>{t("schedule.delete_column")}</th>
              </tr>
            </thead>
            <tbody>
              {archived.map((schedule) => (
                <tr key={schedule.id}>
                  <td>
                    {new Date(schedule.scheduled_at).toLocaleString("de-DE")}
                    {schedule.executed_at && <small> · {t("schedule.executed_at", { time: new Date(schedule.executed_at).toLocaleString("de-DE") })}</small>}
                  </td>
                  <td>{schedule.action === "publish" ? t("schedule.publish") : t("schedule.unpublish")}</td>
                  <td>{schedule.version_number ? String(schedule.version_number) : t("schedule.latest_version")}</td>
                  <td><input type="checkbox" checked={false} disabled aria-label={t("schedule.active_column")} /></td>
                  <td>
                    <button
                      type="button"
                      className="extras-remove"
                      disabled={saving}
                      aria-label={t("schedule.delete")}
                      onClick={() => void deleteArchived(schedule.id)}
                    >
                      <Icon name="delete" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
              {archived.length === 0 && (
                <tr>
                  <td colSpan={5} className="grid-empty">
                    {t("schedule.archive_empty")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {stagedCount > 0 && (
        <div className="extras-properties-staging-bar">
          <span className="extras-properties-staging-hint">
            {t("extras.properties_staged_hint", { count: stagedCount })}
          </span>
          <button type="button" disabled={saving} onClick={discard}>
            {t("common.discard")}
          </button>
          <button type="button" className="primary" disabled={saving} onClick={() => void saveAll()}>
            {t("common.save")}
          </button>
        </div>
      )}
      <p className="hint">
        {t("schedule.hint")}
      </p>
    </div>
  );
}

function DateTimeHint() {
  return null;
}

// toLocalInput converts an ISO instant to the local picker value
// (YYYY-MM-DDTHH:mm) the DateTimePicker works with.
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// DependencyView (ReferenceCMS-style): two tables side by side —
// "Benötigt" (what this element uses) left, "Benötigt von" (who
// uses this element) right — each with Untertyp | Pfad | Öffnen.
// The open icon jumps to the referenced element's tab; each side
// paginates independently (default 20 per page, like ReferenceCMS).
function DependencyView({
  dependencies,
  onOpen,
}: {
  dependencies: ElementDependencies | null;
  onOpen: (kind: ElementKind, id: number) => void;
}) {
  const t = useT();
  const [requiresPage, setRequiresPage] = useState(1);
  const [requiredByPage, setRequiredByPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  if (dependencies === null) {
    return <p className="hint">{t("dependencies.loading")}</p>;
  }

  const total = dependencies.requires.length + dependencies.required_by.length;

  const renderSide = (
    titleKey: string,
    rows: DependencyEdge[],
    page: number,
    setPage: (next: number) => void,
    icon: string,
  ) => {
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    const safePage = Math.min(page, pages);
    const slice = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
    return (
      <div className="dependencies-side">
        <h4 className="dependencies-side-title">
          <Icon name={icon} aria-hidden /> {t(titleKey)}
        </h4>
        <table className="grid-table dependencies-table">
          <thead>
            <tr>
              <th>{t("dependencies.subtype_column")}</th>
              <th>{t("dependencies.path_column")}</th>
              <th>{t("dependencies.open_column")}</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((edge) => (
              <tr
                key={`${edge.kind}-${edge.target_kind}-${edge.target_id}-${edge.field_name ?? ""}`}
                onClick={() => onOpen(edge.target_kind, edge.target_id)}
              >
                <td className="dependencies-subtype" title={edge.target_kind}>
                  <Icon name={subtypeIcon(edge.target_kind)} aria-hidden />
                </td>
                <td>
                  <span className="dependencies-path">{edge.target_path || `#${edge.target_id}`}</span>
                  {edge.field_name && <span className="tree-hint"> ({edge.field_name})</span>}
                </td>
                <td>
                  <button
                    type="button"
                    className="dependencies-open"
                    aria-label={t("dependencies.open_element", { path: edge.target_path || `#${edge.target_id}` })}
                    title={t("dependencies.open_element", { path: edge.target_path || `#${edge.target_id}` })}
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(edge.target_kind, edge.target_id);
                    }}
                  >
                    <Icon name="open_in_new" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="grid-empty">
                  {titleKey === "dependencies.required_title" ? t("dependencies.none") : t("dependencies.not_referenced")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {rows.length > pageSize && (
          <div className="dependencies-pager">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              <Icon name="keyboard_arrow_left" aria-hidden />
            </button>
            <span>{safePage} / {pages}</span>
            <button type="button" disabled={safePage >= pages} onClick={() => setPage(safePage + 1)}>
              <Icon name="keyboard_arrow_right" aria-hidden />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="extras-dependencies">
      <div className="dependencies-columns">
        {renderSide("dependencies.required_title", dependencies.requires, requiresPage, setRequiresPage, "link")}
        {renderSide("dependencies.required_by_title", dependencies.required_by, requiredByPage, setRequiredByPage, "account_tree")}
      </div>
      {total > 0 && (
        <div className="dependencies-total">
          <span>{t("dependencies.total_entries", { count: total })}</span>
          <label className="dependencies-per-page">
            <StudioSelect
              value={String(pageSize)}
              ariaLabel={t("dependencies.per_page")}
              options={[
                { value: "10", label: "10" },
                { value: "20", label: "20" },
                { value: "50", label: "50" },
                { value: "100", label: "100" },
              ]}
              onChange={(next) => {
                setPageSize(Number(next));
                setRequiresPage(1);
                setRequiredByPage(1);
              }}
            />
            <span>{t("dependencies.per_page")}</span>
          </label>
        </div>
      )}
    </div>
  );
}

// subtypeIcon maps a dependency target kind to its ReferenceCMS-style
// material icon in the Untertyp column.
function subtypeIcon(kind: ElementKind): string {
  switch (kind) {
    case "asset":
      return "image";
    case "object":
      return "category";
    default:
      return "description";
  }
}

/*__DEP_IMPORTS__*/

// PropertyList shows the resolved properties in the shared
// PropertiesTable (same grid as the predefined definitions):
// inherited ones are read-only (they carry the source path), own ones
// carry a type-correct editor and an inheritable toggle. Defined
// properties offered for this element kind can be pulled onto the
// element; a free-form custom row stays in the table footer.
function PropertyList({
  kind,
  id,
  properties,
  busy,
  onSave,
  onRemove,
  onDirtyChange,
  saveRef,
}: {
  kind: ElementKind;
  id: number;
  properties: ElementProperty[];
  busy: boolean;
  /** Persist the full staged draft (adds, edits, removes) in one go. */
  onSave: (property: ElementProperty) => Promise<void>;
  onRemove: (key: string) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const t = useT();
  const pushToast = useToastStore((state) => state.push);
  const [draftKey, setDraftKey] = useState("");
  const [draftType, setDraftType] = useState("text");
  const [definitions, setDefinitions] = useState<PredefinedProperty[]>([]);
  const [selectedDefinition, setSelectedDefinition] = useState("");
  const [viewMode, setViewMode] = useState<"editable" | "all">("all");
  const [customOpen, setCustomOpen] = useState(false);
  // Staged draft (ReferenceCMS-style): adds/edits/removes apply locally
  // first and only persist on Save, so an accidental delete can be
  // discarded by reloading the tab.
  const [draft, setDraft] = useState<ElementProperty[] | null>(null);
  const [removedKeys, setRemovedKeys] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const staged = draft ?? properties;
  const dirtyKeys = new Set<string>();
  for (const entry of staged) {
    const original = properties.find((candidate) => candidate.key === entry.key && !candidate.inherited);
    if (!original || original.data !== entry.data || original.inheritable !== entry.inheritable || original.type !== entry.type) {
      dirtyKeys.add(entry.key);
    }
  }
  const isDirty = dirtyKeys.size > 0 || removedKeys.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // The owning tab's Save flushes this draft (same save action,
  // same versioning as editables).
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = async () => {
      await saveDraftRef.current();
    };
    return () => {
      saveRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveRef]);

  const stageProperty = (next: ElementProperty) => {
    setDraft((current) => {
      const base = current ?? properties;
      const exists = base.some((entry) => entry.key === next.key);
      return exists
        ? base.map((entry) => (entry.key === next.key ? { ...entry, ...next } : entry))
        : [...base, next];
    });
    setRemovedKeys((current) => current.filter((key) => key !== next.key));
  };

  const stageRemove = (key: string) => {
    setDraft((current) => (current ?? properties).filter((entry) => entry.key !== key));
    setRemovedKeys((current) => {
      const wasOwn = properties.some((entry) => entry.key === key && !entry.inherited);
      return wasOwn && !current.includes(key) ? [...current, key] : current;
    });
  };

  const saveDraftRef = useRef<() => Promise<void>>(async () => undefined);
  const saveDraft = async () => {
    setSaving(true);
    try {
      for (const key of removedKeys) {
        await onRemove(key);
      }
      for (const entry of staged) {
        if (entry.inherited) continue;
        if (dirtyKeys.has(entry.key)) {
          await onSave({ ...entry, inherited: false });
        }
      }
      setDraft(null);
      setRemovedKeys([]);
      pushToast(t("extras.properties_saved"), "success");
      onDirtyChange?.(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  saveDraftRef.current = saveDraft;

  useEffect(() => {
    let active = true;
    listPredefinedForElement(kind, id)
      .then((rows) => {
        if (active) setDefinitions(rows);
      })
      .catch(() => {
        if (active) setDefinitions([]);
      });
    return () => {
      active = false;
    };
  }, [kind, id]);

  const ownKeys = new Set(staged.filter((property) => !property.inherited).map((property) => property.key));
  const availableDefinitions = definitions.filter((definition) => !ownKeys.has(definition.key));

  const submitDraft = () => {
    if (!draftKey.trim()) {
      return;
    }
    stageProperty({ key: draftKey.trim(), type: draftType, data: "", inheritable: false, inherited: false });
    setDraftKey("");
    setDraftType("text");
    pushToast(t("extras.property_added", { key: draftKey.trim() }), "success");
  };

  const visibleProperties = viewMode === "all" ? staged : staged.filter((property) => !property.inherited);

  return (
    <div className="extras-properties">
      <div className="extras-properties-toolbar" role="group" aria-label={t("extras.properties")}>
        <div className="extras-properties-segment" role="tablist" aria-label={t("extras.properties_view")}>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "editable"}
            className={viewMode === "editable" ? "is-active" : ""}
            onClick={() => setViewMode("editable")}
          >
            {t("extras.properties_editable")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "all"}
            className={viewMode === "all" ? "is-active" : ""}
            onClick={() => setViewMode("all")}
          >
            {t("extras.properties_all")}
          </button>
        </div>
        {availableDefinitions.length > 0 && (
          <select
            className="extras-properties-defined"
            value={selectedDefinition}
            disabled={busy}
            aria-label={t("extras.property_add_defined")}
            onChange={(event) => {
              const key = event.target.value;
              setSelectedDefinition(key);
              if (key) {
                const definition = definitions.find((candidate) => candidate.key === key);
                if (definition) {
                  stageProperty({
                    key: definition.key,
                    type: definition.type,
                    data: definition.data,
                    inheritable: definition.inheritable,
                    inherited: false,
                  });
                  setSelectedDefinition("");
                  pushToast(t("extras.property_added", { key: definition.key }), "success");
                }
              }
            }}
          >
            <option value="">{t("extras.predefined_properties")}</option>
            {availableDefinitions.map((definition) => (
              <option key={definition.key} value={definition.key}>
                {definition.name} ({definition.key})
              </option>
            ))}
          </select>
        )}
        {!customOpen ? (
          <button
            type="button"
            className="extras-properties-new"
            disabled={busy}
            onClick={() => setCustomOpen(true)}
          >
            <Icon name="add_box" aria-hidden /> {t("extras.new_custom_property")}
          </button>
        ) : (
          <form
            className="extras-properties-custom-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draftKey.trim()) return;
              void submitDraft();
              setCustomOpen(false);
            }}
          >
            <input
              autoFocus
              placeholder={t("extras.property_key")}
              value={draftKey}
              onChange={(event) => setDraftKey(event.target.value)}
              disabled={busy}
              aria-label={t("extras.property_key")}
            />
            <select value={draftType} onChange={(event) => setDraftType(event.target.value)} disabled={busy} aria-label={t("common.type")}>
              {PROPERTY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(propertyTypeLabelKey(type))}
                </option>
              ))}
            </select>
            <button type="submit" className="extras-add" disabled={busy || !draftKey.trim()} aria-label={t("extras.property_add")}>
              <Icon name="check" aria-hidden />
            </button>
            <button
              type="button"
              className="extras-remove"
              disabled={busy}
              aria-label={t("common.cancel")}
              onClick={() => setCustomOpen(false)}
            >
              <Icon name="close" aria-hidden />
            </button>
          </form>
        )}
      </div>
      <PropertiesTable
        mode="element"
        properties={visibleProperties}
        definitions={definitions}
        busy={busy || saving}
        onSaveProperty={async (property) => { stageProperty(property); }}
        onRemoveProperty={async (key) => { stageRemove(key); }}
        emptyLabel={t("extras.no_properties")}
      />
    </div>
  );
}

// TagList (ReferenceCMS-style assignment view): tag tree with
// checkboxes on the left, "Zugewiesene Tags" table on the right
// (Pfad + Entfernen), plus "Tags auf Kinder anwenden". Changes
// stage locally and persist with the element save (like
// properties); the children propagation runs immediately.
function TagList({
  tags,
  assigned,
  busy,
  onToggle,
  onApplyToChildren,
}: {
  tags: Tag[];
  assigned: Tag[];
  busy: boolean;
  onToggle: (tag: Tag, assigned: boolean) => Promise<void>;
  onApplyToChildren: (tagIDs: number[]) => Promise<void>;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [applying, setApplying] = useState(false);
  const byID = new Map(tags.map((tag) => [tag.id, tag]));
  const pathOf = (tag: Tag): string => {
    const parts: string[] = [];
    let current: Tag | undefined = tag;
    const seen = new Set<number>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      parts.unshift(current.name);
      current = current.parent_id !== null ? byID.get(current.parent_id) : undefined;
    }
    return "/" + parts.join("/");
  };
  const assignedIDs = new Set(assigned.map((tag) => tag.id));
  const needle = query.trim().toLowerCase();

  // Flattened visible rows (parents of matches stay visible).
  const visibleRows: { tag: Tag; depth: number }[] = [];
  const walk = (parentID: number | null, depth: number) => {
    for (const tag of tags.filter((candidate) => candidate.parent_id === parentID)) {
      const subtreeMatches =
        !needle ||
        tag.name.toLowerCase().includes(needle) ||
        tags.some((candidate) => candidate.name.toLowerCase().includes(needle) && isDescendantOf(candidate, tag.id, byID));
      if (subtreeMatches) {
        visibleRows.push({ tag, depth });
        walk(tag.id, depth + 1);
      }
    }
  };
  walk(null, 0);

  const applyToChildren = async () => {
    setApplying(true);
    try {
      await onApplyToChildren([...assignedIDs]);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="tags-assignment">
      <div className="tags-assignment-tree-panel">
        <label className="tags-assignment-search">
          <Icon name="search" aria-hidden />
          <StudioInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="tags-assignment-tree">
          <div className="tag-config-row tag-config-root">
            <span className="tag-config-toggle" aria-hidden>▾</span>
            <Icon name="folder_open" aria-hidden />
            <span className="tag-config-name">{t("tags.all_tags")}</span>
          </div>
          {visibleRows.map(({ tag, depth }) => {
            const isAssigned = assignedIDs.has(tag.id);
            return (
              <label
                key={tag.id}
                className={`tag-assign-row${isAssigned ? " is-assigned" : ""}`}
                style={{ marginLeft: `${(depth + 1) * 20}px` }}
              >
                <input
                  type="checkbox"
                  checked={isAssigned}
                  disabled={busy}
                  onChange={() => void onToggle(tag, isAssigned)}
                />
                <Icon name="label" aria-hidden />
                <span>{tag.name}</span>
              </label>
            );
          })}
          {tags.length === 0 && <p className="hint">{t("extras.no_tags_admin")}</p>}
        </div>
      </div>
      <div className="tags-assignment-detail">
        <div className="tags-assignment-head">
          <strong>{t("tags.assigned_title")}</strong>
          <StudioSelect
            value=""
            placeholder={t("tags.apply_children")}
            ariaLabel={t("tags.apply_children")}
            disabled={busy || applying || assigned.length === 0}
            options={[{ value: "apply", label: t("tags.apply_children") }]}
            onChange={() => void applyToChildren()}
          />
        </div>
        <table className="grid-table tags-assigned-table">
          <thead>
            <tr>
              <th>{t("tags.path_column")}</th>
              <th>{t("tags.remove_column")}</th>
            </tr>
          </thead>
          <tbody>
            {assigned.map((tag) => (
              <tr key={tag.id}>
                <td>{pathOf(tag)}</td>
                <td>
                  <button
                    type="button"
                    className="extras-remove"
                    disabled={busy}
                    aria-label={t("tags.remove_tag", { name: tag.name })}
                    onClick={() => void onToggle(tag, true)}
                  >
                    <Icon name="delete" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
            {assigned.length === 0 && (
              <tr>
                <td colSpan={2} className="grid-empty">
                  {t("tags.none_assigned")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function isDescendantOf(candidate: Tag, ancestorID: number, byID: Map<number, Tag>): boolean {
  let current: Tag | undefined = candidate;
  const seen = new Set<number>();
  while (current && current.parent_id !== null && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.parent_id === ancestorID) return true;
    current = byID.get(current.parent_id);
  }
  return false;
}

// NoteList (ReferenceCMS-style "Notizen & Ereignisse"): header with
// "+ Neu", one collapsible card per note (Titel | Autor, Typ-
// Badge, Datum, Löschen, Körper). Creating opens the modal with
// Typ (StudioSelect: content/seo/warning/notice/event), Titel*
// and Beschreibung — like ReferenceCMS's new-note dialog.
const NOTE_TYPES = ["content", "seo", "warning", "notice", "event"] as const;

function NoteList({
  notes,
  busy,
  onAdd,
  onRemove,
}: {
  notes: ElementNote[];
  busy: boolean;
  onAdd: (title: string, description: string, type: string) => Promise<void>;
  onRemove: (noteId: number) => Promise<void>;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [draftType, setDraftType] = useState<string>("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!draftTitle.trim()) return;
    setSaving(true);
    try {
      await onAdd(draftTitle.trim(), draftDescription.trim(), draftType || "notice");
      setDraftType("");
      setDraftTitle("");
      setDraftDescription("");
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="extras-notes-ReferenceCMS">
      <div className="notes-toolbar">
        <strong>{t("notes.title")}</strong>
        <button type="button" disabled={busy} onClick={() => setOpen(true)}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
      </div>
      {notes.map((note) => {
        const isOpen = expanded[note.id] ?? true;
        return (
          <section key={note.id} className="note-card">
            <div className="note-card-head">
              <button
                type="button"
                className="note-card-title"
                aria-expanded={isOpen}
                onClick={() => setExpanded((current) => ({ ...current, [note.id]: !isOpen }))}
              >
                <strong>{note.title}</strong>
                {note.username && (
                  <>
                    <span className="note-card-separator" aria-hidden>|</span>
                    <span className="note-card-author">{note.username}</span>
                  </>
                )}
                <Icon name={isOpen ? "expand_less" : "expand_more"} aria-hidden />
              </button>
              <span className="note-card-meta">
                <span className="note-type-badge">{note.type}</span>
                <span className="note-card-date">
                  {new Date(note.created_at).toLocaleString("de-DE")}
                </span>
                <button
                  type="button"
                  className="extras-remove"
                  disabled={busy}
                  aria-label={t("notes.delete")}
                  onClick={() => void onRemove(note.id)}
                >
                  <Icon name="delete" aria-hidden />
                </button>
              </span>
            </div>
            {isOpen && (
              <div className="note-card-body">
                {note.description || <span className="note-card-empty">—</span>}
              </div>
            )}
          </section>
        );
      })}
      {notes.length === 0 && <p className="hint">{t("notes.none")}</p>}
      {open && (
        <Modal
          title={t("notes.new_note")}
          onClose={() => setOpen(false)}
          footer={(
            <>
              <button type="button" disabled={saving} onClick={() => setOpen(false)}>
                {t("common.cancel")}
              </button>
              <button type="button" className="primary" disabled={saving || !draftTitle.trim()} onClick={() => void submit()}>
                {t("common.save")}
              </button>
            </>
          )}
        >
          <div className="modal-form">
            <StudioField label={t("notes.type")}>
              <StudioSelect
                value={draftType}
                placeholder={t("notes.type_select")}
                ariaLabel={t("notes.type")}
                options={NOTE_TYPES.map((type) => ({ value: type, label: type }))}
                onChange={setDraftType}
              />
            </StudioField>
            <StudioField label={`${t("notes.note_title")} *`}>
              <StudioInput
                autoFocus
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                disabled={saving}
                aria-label={t("notes.note_title")}
              />
            </StudioField>
            <StudioField label={t("notes.description")}>
              <textarea
                rows={4}
                value={draftDescription}
                onChange={(event) => setDraftDescription(event.target.value)}
                disabled={saving}
                aria-label={t("notes.description")}
              />
            </StudioField>
          </div>
        </Modal>
      )}
    </div>
  );
}
