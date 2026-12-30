// Planned publishing of an element.
import { useEffect, useState } from "react";

import { listDocumentVersions } from "../../../api/documents";
import {
  addElementSchedule,
  deleteElementSchedule,
  updateElementSchedule,
  type ElementKind,
  type ElementSchedule,
} from "../../../api/elements";
import { getObject } from "../../../api/endpoints";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { Icon } from "../../ui/Icon";
import { StudioSelect, type StudioSelectOption } from "../../ui/StudioSelect";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { relativeTime } from "./NoteList";

// ScheduleView plans publish/unpublish actions (editor-style):
// toolbar with New + "Geplante Aufgaben speichern", a segment
// (Bevorstehend / Alle geplant) and a "Nur aktive" toggle above
// the table Datum & Uhrzeit | Aktion | Version | Aktiv | Löschen.
// Rows are staged like properties: nothing persists until Save.
export function ScheduleView({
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
