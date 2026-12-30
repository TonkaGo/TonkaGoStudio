// Notes, tasks and reviews of an element.
import { useMemo, useState } from "react";

import type { ElementNote } from "../../../api/elements";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { StudioInput } from "../../ui/StudioFormElements";
import { uiConfirm } from "../../ui/dialogs";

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

export function relativeTime(iso: string, locale: string): string {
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

export function NoteList({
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
