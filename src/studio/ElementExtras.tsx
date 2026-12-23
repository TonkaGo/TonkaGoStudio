import { PageSizeSelect } from "./ui/PageSizeSelect";
// ElementExtras: the shared properties/tags/notes panel of the three
// element tabs (documents, assets, objects) — one component, no
// duplicated feature code (editor-style element side panel).
import { useT } from "./i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import { AssignedTagsTable } from "./ui/AssignedTagsTable";
import { TagTreePicker } from "./ui/TagTreePicker";
import { pushErrorToast, useToastStore } from "./ui/toastStore";
import { uiConfirm } from "./ui/dialogs";
import { StudioInput } from "./ui/StudioFormElements";
import { DateTimePicker } from "./ui/DateTimePicker";
import { StudioSelect, type StudioSelectOption } from "./ui/StudioSelect";
import { listDocumentVersions } from "../api/documents";
import { getObject } from "../api/endpoints";

export type ExtrasSection = "eigenschaften" | "tags" | "notizen" | "abhaengigkeiten" | "zeitplan";

interface Props {
  kind: ElementKind;
  id: number;
  section: ExtrasSection;
  scheduleActions?: React.ReactNode;
  /** Reports staged (unsaved) property changes to the owning tab so
   *  the page dirty flag (`*`, close warning) covers properties
   *  exactly like editables — no separate save button. */
  onPropertiesDirtyChange?: (dirty: boolean) => void;
  /** Ref registration: the owning tab's Save flushes staged
   *  property changes through this callback. */
  propertiesSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}

export function ElementExtras({ kind, id, section, scheduleActions, onPropertiesDirtyChange, propertiesSaveRef }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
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
    openTab({ kind: targetKind, title: `${t(`common.kind_${targetKind}`)} ${targetId}`, ref: targetId });
  };

  return (
    <section className="element-extras element-extras-controlled">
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
      {section === "zeitplan" && scheduleActions}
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

// ScheduleView plans publish/unpublish actions (editor-style):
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

  const [viewMode, setViewMode] = useState<"pending" | "archive">("pending");
  const [staged, setStaged] = useState<ElementSchedule[] | null>(null);
  const [removedIDs, setRemovedIDs] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const rows = staged ?? schedules;
  // New rows (negative ids) stay at the end while editing; saved ones by time.
  const visible = rows
    .filter((schedule) => !schedule.executed_at)
    .sort((a, b) => (a.id < 0) !== (b.id < 0) ? (a.id < 0 ? 1 : -1) : a.scheduled_at.localeCompare(b.scheduled_at));
  const archived = rows.filter((schedule) => Boolean(schedule.executed_at));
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

  const locale = document.documentElement.lang || navigator.language || "de";
  const actionOptions = [
    { value: "publish", label: t("schedule.publish") },
    { value: "unpublish", label: t("schedule.unpublish") },
    { value: "delete", label: t("schedule.delete_action") },
    { value: "publish_version", label: t("schedule.publish_version") },
  ];
  const actionLabel = (action: string) => actionOptions.find((option) => option.value === action)?.label ?? action;
  const isChanged = (schedule: ElementSchedule) => {
    const original = schedules.find((candidate) => candidate.id === schedule.id);
    return original !== undefined && (
      original.action !== schedule.action ||
      original.scheduled_at !== schedule.scheduled_at ||
      (original.version_number ?? undefined) !== (schedule.version_number ?? undefined)
    );
  };
  const versionsAvailable = kind !== "asset";

  return (
    <div className="extras-schedules">
      <div className="schedule-toolbar">
        <div className="schedule-segment" role="tablist" aria-label={t("schedule.title")}>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "pending"}
            className={viewMode === "pending" ? "is-active" : ""}
            onClick={() => setViewMode("pending")}
          >
            <Icon name="event_upcoming" aria-hidden /> {t("schedule.tab_pending")} <span>{visible.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "archive"}
            className={viewMode === "archive" ? "is-active" : ""}
            onClick={() => setViewMode("archive")}
          >
            <Icon name="inventory_2" aria-hidden /> {t("schedule.archived")} <span>{archived.length}</span>
          </button>
        </div>
        {viewMode === "pending" ? (
          <button type="button" className="primary" disabled={saving} onClick={addRow}>
            <Icon name="add" aria-hidden /> {t("schedule.new_task")}
          </button>
        ) : (
          <button type="button" disabled={saving || archived.length === 0} onClick={() => void clearArchive()}>
            <Icon name="delete_sweep" aria-hidden /> {t("schedule.clear_archive")}
          </button>
        )}
      </div>

      {viewMode === "pending" && (
        visible.length === 0 ? (
          <div className="schedule-empty">
            <Icon name="event_available" aria-hidden />
            <strong>{t("schedule.none")}</strong>
            <span>{t("schedule.empty_hint")}</span>
            <button type="button" disabled={saving} onClick={addRow}>
              <Icon name="add" aria-hidden /> {t("schedule.new_task")}
            </button>
          </div>
        ) : (
          <ol className="schedule-list">
            {visible.map((schedule) => {
              const isNew = schedule.id < 0;
              const changed = !isNew && isChanged(schedule);
              const when = new Date(schedule.scheduled_at);
              const overdue = when.getTime() < Date.now();
              return (
                <li key={schedule.id} className={`schedule-item is-${schedule.action}${isNew ? " is-new" : ""}${changed ? " is-changed" : ""}`}>
                  <span className="schedule-item-icon" aria-hidden>
                    <Icon name={SCHEDULE_ACTION_ICONS[schedule.action] ?? "schedule"} />
                  </span>
                  <div className="schedule-item-fields">
                    <label className="studio-field">
                      <span className="studio-field-label">{t("schedule.datetime_column")}</span>
                      <DateTimePicker
                        mode="datetime"
                        value={toLocalInput(schedule.scheduled_at)}
                        disabled={saving}
                        onChange={(value) => patchRow(schedule.id, { scheduled_at: value ? new Date(value).toISOString() : schedule.scheduled_at })}
                      />
                    </label>
                    <label className="studio-field">
                      <span className="studio-field-label">{t("schedule.action_column")}</span>
                      <StudioSelect
                        value={schedule.action}
                        disabled={saving}
                        ariaLabel={t("schedule.action_column")}
                        options={actionOptions}
                        onChange={(next) => patchRow(schedule.id, { action: next as ElementSchedule["action"] })}
                      />
                    </label>
                    {versionsAvailable && (schedule.action === "publish_version" || schedule.action === "publish") && (
                      <label className="studio-field">
                        <span className="studio-field-label">{t("schedule.version_column")}</span>
                        <StudioSelect
                          required={schedule.action === "publish_version"}
                          value={schedule.version_number ? String(schedule.version_number) : ""}
                          placeholder={t("schedule.latest_version")}
                          disabled={saving}
                          ariaLabel={t("schedule.version_column")}
                          options={[{ value: "", label: t("schedule.latest_version") }, ...versions]}
                          onChange={(next) => patchRow(schedule.id, { version_number: next ? Number(next) : undefined })}
                        />
                      </label>
                    )}
                  </div>
                  <div className="schedule-item-meta">
                    {isNew ? (
                      <span className="studio-pill is-primary">{t("schedule.status_new")}</span>
                    ) : changed ? (
                      <span className="studio-pill is-warning">{t("schedule.status_changed")}</span>
                    ) : null}
                    <span className={`schedule-item-when${overdue ? " is-overdue" : ""}`} title={when.toLocaleString(locale)}>
                      <Icon name={overdue ? "running_with_errors" : "hourglass_top"} aria-hidden />
                      {overdue ? t("schedule.overdue") : relativeTime(schedule.scheduled_at, locale)}
                    </span>
                    <button
                      type="button"
                      className="icon-button danger"
                      disabled={saving}
                      aria-label={t("schedule.delete")}
                      title={t("schedule.delete")}
                      onClick={() => removeRow(schedule.id)}
                    >
                      <Icon name="delete" aria-hidden />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )
      )}

      {viewMode === "archive" && (
        archived.length === 0 ? (
          <div className="schedule-empty">
            <Icon name="inventory_2" aria-hidden />
            <strong>{t("schedule.archive_empty")}</strong>
          </div>
        ) : (
          <ol className="schedule-list is-archive">
            {[...archived]
              .sort((a, b) => (b.executed_at ?? "").localeCompare(a.executed_at ?? ""))
              .map((schedule) => (
                <li key={schedule.id} className={`schedule-item is-${schedule.action} is-done`}>
                  <span className="schedule-item-icon" aria-hidden>
                    <Icon name="check" />
                  </span>
                  <div className="schedule-item-summary">
                    <strong>{actionLabel(schedule.action)}</strong>
                    {schedule.version_number ? <span className="studio-pill">v{schedule.version_number}</span> : null}
                    <span className="hint">
                      {t("schedule.planned_for", { time: new Date(schedule.scheduled_at).toLocaleString(locale) })}
                      {schedule.executed_at && ` · ${t("schedule.done_at", { time: new Date(schedule.executed_at).toLocaleString(locale) })}`}
                    </span>
                  </div>
                  <div className="schedule-item-meta">
                    <button
                      type="button"
                      className="icon-button danger"
                      disabled={saving}
                      aria-label={t("schedule.delete")}
                      title={t("schedule.delete")}
                      onClick={() => void deleteArchived(schedule.id)}
                    >
                      <Icon name="delete" aria-hidden />
                    </button>
                  </div>
                </li>
              ))}
          </ol>
        )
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
            <Icon name="save" aria-hidden /> {t("schedule.save_tasks")}
          </button>
        </div>
      )}
      <p className="hint schedule-hint"><Icon name="info" aria-hidden /> {t("schedule.hint")}</p>
    </div>
  );
}

const SCHEDULE_ACTION_ICONS: Record<string, string> = {
  publish: "publish",
  unpublish: "unpublished",
  delete: "delete_forever",
  publish_version: "history",
};

// toLocalInput converts an ISO instant to the local picker value
// (YYYY-MM-DDTHH:mm) the DateTimePicker works with.
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// DependencyView (editor-style): two tables side by side —
// "Benötigt" (what this element uses) left, "Benötigt von" (who
// uses this element) right — each with Untertyp | Pfad | Öffnen.
// The open icon jumps to the referenced element's tab; each side
// paginates independently (default 20 per page, like the editor).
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
          <span className="dependencies-side-icon" aria-hidden><Icon name={icon} aria-hidden /></span>
          <span className="dependencies-side-label">{t(titleKey)}</span>
          <span className="studio-pill">{rows.length}</span>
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
          <div className="dependencies-per-page">
            <PageSizeSelect
              value={pageSize}
              sizes={[10, 20, 50, 100]}
              label={t("dependencies.per_page")}
              onChange={size => {
                setPageSize(size);
                setRequiresPage(1);
                setRequiredByPage(1);
              }}
            />
            <span>{t("dependencies.per_page")}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// subtypeIcon maps a dependency target kind to its editor-style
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
 // Staged draft (editor-style): adds/edits/removes apply locally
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

// TagList: tag tree (all tags, searchable) and the assigned tags as
// chips, side by side as two cards. Changes stage locally and persist
// with the element save (like properties); "apply to children" runs
// immediately.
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
  const [applying, setApplying] = useState(false);
  const assignedIDs = useMemo(() => new Set(assigned.map((tag) => tag.id)), [assigned]);

  const applyToChildren = async () => {
    setApplying(true);
    try {
      await onApplyToChildren([...assignedIDs]);
      useToastStore.getState().push(t("tags.applied_children", { count: assignedIDs.size }), "success");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="tags-assignment">
      <section className="studio-card tags-assignment-picker">
        <header>
          <Icon name="account_tree" aria-hidden />
          <h4>{t("tags.all_tags")}</h4>
          <span className="studio-pill">{tags.length}</span>
        </header>
        <TagTreePicker
          tags={tags}
          selectedIDs={assignedIDs}
          disabled={busy}
          onToggle={(tag, isAssigned) => void onToggle(tag, isAssigned)}
        />
      </section>
      <section className="studio-card tags-assignment-detail">
        <header>
          <Icon name="sell" aria-hidden />
          <h4>{t("tags.assigned_title")}</h4>
          <span className="studio-pill">{assigned.length}</span>
          <button
            type="button"
            className="studio-card-head-action"
            disabled={busy || applying || assigned.length === 0}
            title={t("tags.apply_children")}
            onClick={() => void applyToChildren()}
          >
            <Icon name="subdirectory_arrow_right" aria-hidden /> {t("tags.apply_children")}
          </button>
        </header>
        <AssignedTagsTable
          tags={tags}
          assigned={assigned}
          busy={busy}
          onRemove={(tag) => void onToggle(tag, true)}
        />
        <p className="hint">{t("tags.assign_hint")}</p>
      </section>
    </div>
  );
}

// NoteList ("Notizen & Ereignisse"): a timeline of note cards with a
// coloured type icon, author and relative date; type filter chips and
// an inline composer instead of a modal.
const NOTE_TYPES = ["content", "seo", "warning", "notice", "event", "task", "review"] as const;
const NOTE_TYPE_ICONS: Record<string, string> = {
  content: "article",
  seo: "travel_explore",
  warning: "warning",
  notice: "info",
  event: "event",
  task: "task_alt",
  review: "fact_check",
};

function noteTypeLabel(t: ReturnType<typeof useT>, type: string): string {
  return (NOTE_TYPES as readonly string[]).includes(type) ? t(`notes.type_${type}`) : type;
}

function relativeTime(iso: string, locale: string): string {
  const date = new Date(iso);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 60) return format.format(seconds, "second");
  if (abs < 3600) return format.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return format.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return format.format(Math.round(seconds / 86400), "day");
  return date.toLocaleDateString(locale);
}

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
  const locale = document.documentElement.lang || navigator.language || "de";
  const [composing, setComposing] = useState(false);
  const [draftType, setDraftType] = useState<string>("notice");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [filter, setFilter] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const note of notes) result[note.type] = (result[note.type] ?? 0) + 1;
    return result;
  }, [notes]);
  const sorted = useMemo(
    () => [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [notes],
  );
  const visible = filter ? sorted.filter((note) => note.type === filter) : sorted;

  const reset = () => {
    setDraftType("notice");
    setDraftTitle("");
    setDraftDescription("");
    setComposing(false);
  };

  const submit = async () => {
    if (!draftTitle.trim()) return;
    setSaving(true);
    try {
      await onAdd(draftTitle.trim(), draftDescription.trim(), draftType || "notice");
      reset();
    } finally {
      setSaving(false);
    }
  };

  const remove = async (note: ElementNote) => {
    const confirmed = await uiConfirm(t("notes.delete_confirm", { title: note.title }), {
      title: t("notes.delete"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (confirmed) await onRemove(note.id);
  };

  return (
    <div className="notes-panel">
      <div className="notes-toolbar">
        <div className="notes-filter" role="tablist" aria-label={t("notes.type")}>
          <button type="button" role="tab" aria-selected={!filter} className={!filter ? "is-active" : undefined} onClick={() => setFilter("")}>
            {t("notes.filter_all")} <span>{notes.length}</span>
          </button>
          {NOTE_TYPES.filter((type) => counts[type]).map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={filter === type}
              className={`is-${type}${filter === type ? " is-active" : ""}`}
              onClick={() => setFilter(filter === type ? "" : type)}
            >
              <Icon name={NOTE_TYPE_ICONS[type]} aria-hidden /> {noteTypeLabel(t, type)} <span>{counts[type]}</span>
            </button>
          ))}
        </div>
        {!composing && (
          <button type="button" className="primary" disabled={busy} onClick={() => setComposing(true)}>
            <Icon name="add" aria-hidden /> {t("notes.new_note")}
          </button>
        )}
      </div>

      {composing && (
        <form
          className="note-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="note-type-picker" role="radiogroup" aria-label={t("notes.type")}>
            {NOTE_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={draftType === type}
                className={`is-${type}${draftType === type ? " is-active" : ""}`}
                onClick={() => setDraftType(type)}
              >
                <Icon name={NOTE_TYPE_ICONS[type]} aria-hidden /> {noteTypeLabel(t, type)}
              </button>
            ))}
          </div>
          <StudioInput
            autoFocus
            value={draftTitle}
            placeholder={`${t("notes.note_title")} *`}
            onChange={(event) => setDraftTitle(event.target.value)}
            disabled={saving}
            aria-label={t("notes.note_title")}
          />
          <textarea
            rows={3}
            value={draftDescription}
            placeholder={t("notes.description")}
            onChange={(event) => setDraftDescription(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void submit();
              }
            }}
            disabled={saving}
            aria-label={t("notes.description")}
          />
          <div className="note-composer-actions">
            <span className="hint">{t("notes.submit_hint")}</span>
            <button type="button" disabled={saving} onClick={reset}>{t("common.cancel")}</button>
            <button type="submit" className="primary" disabled={saving || !draftTitle.trim()}>
              <Icon name="save" aria-hidden /> {t("common.save")}
            </button>
          </div>
        </form>
      )}

      {notes.length === 0 && !composing ? (
        <div className="notes-empty">
          <Icon name="sticky_note_2" aria-hidden />
          <strong>{t("notes.none")}</strong>
          <span>{t("notes.empty_hint")}</span>
        </div>
      ) : (
        <ol className="notes-timeline">
          {visible.map((note) => (
            <li key={note.id} className={`note-item is-${NOTE_TYPES.includes(note.type as typeof NOTE_TYPES[number]) ? note.type : "notice"}`}>
              <span className="note-item-icon" aria-hidden>
                <Icon name={NOTE_TYPE_ICONS[note.type] ?? "sticky_note_2"} />
              </span>
              <article className="note-item-card">
                <header>
                  <strong className="note-item-title">{note.title}</strong>
                  <span className="note-item-type">{noteTypeLabel(t, note.type)}</span>
                  <button
                    type="button"
                    className="icon-button note-item-delete"
                    disabled={busy}
                    aria-label={t("notes.delete")}
                    title={t("notes.delete")}
                    onClick={() => void remove(note)}
                  >
                    <Icon name="delete" aria-hidden />
                  </button>
                </header>
                {note.description && <p className="note-item-body">{note.description}</p>}
                <footer>
                  {note.username && (
                    <span className="note-item-author">
                      <span className="note-item-avatar" aria-hidden>{note.username.slice(0, 1).toUpperCase()}</span>
                      {note.username}
                    </span>
                  )}
                  <time dateTime={note.created_at} title={new Date(note.created_at).toLocaleString(locale)}>
                    {relativeTime(note.created_at, locale)}
                  </time>
                </footer>
              </article>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
