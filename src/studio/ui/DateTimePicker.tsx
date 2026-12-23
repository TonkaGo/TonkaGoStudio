import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "../i18n";
import { Icon } from "./Icon";

// DateTimePicker: the one global date/datetime input of the studio
// (editor-style calendar popover like the schedule editor). Modes:
// "date" (YYYY-MM-DD) and "datetime" (YYYY-MM-DDTHH:mm), matching
// the native input values the backend already accepts — swapping
// native date inputs for this component needs no data changes.
// Keyboard: focus the field, type, or open with the calendar button
// and navigate with arrows/Enter/Escape.
export interface DateTimePickerProps {
  value: string;
  onChange: (value: string) => void;
  mode?: "date" | "datetime";
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  /** First and last day offered (YYYY-MM-DD). Typed values are not limited, the caller checks them. */
  min?: string;
  max?: string;
}

// Names follow the interface language; 4 January 2026 was a Sunday.
function calendarNames(language: string | undefined) {
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  return {
    weekdays: Array.from({ length: 7 }, (_, day) => weekday.format(new Date(2026, 0, 4 + day))),
    month: new Intl.DateTimeFormat(language, { month: "short", year: "numeric" }),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function parseValue(value: string, mode: "date" | "datetime"): Date | null {
  if (!value) return null;
  const date = mode === "datetime" ? new Date(value) : new Date(value + "T00:00:00");
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatValue(date: Date, mode: "date" | "datetime"): string {
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return mode === "datetime" ? `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
}

function displayValue(value: string, mode: "date" | "datetime"): string {
  const date = parseValue(value, mode);
  if (!date) return value;
  const base = `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
  return mode === "datetime" ? `${base} ${pad(date.getHours())}:${pad(date.getMinutes())}` : base;
}

// parseTyped reads what an editor types: the shown format (day first) or
// an ISO date. Date.parse would read 06.12.2027 as 12 June. Without a time
// it keeps the given one. Incomplete and impossible dates return null.
export function parseTyped(text: string, hour = 0, minute = 0): Date | null {
  const local = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ T,]+(\d{1,2}):(\d{2}))?$/.exec(text.trim());
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2}))?$/.exec(text.trim());
  const match = local ?? iso;
  if (!match) return null;
  const [day, month, year] = (local ? [match[1], match[2], match[3]] : [match[3], match[2], match[1]]).map(Number);
  const hours = match[4] === undefined ? hour : Number(match[4]);
  const minutes = match[5] === undefined ? minute : Number(match[5]);
  if (year < 1000 || hours > 23 || minutes > 59) return null;
  const date = new Date(year, month - 1, day, hours, minutes);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function DateTimePicker({
  value,
  onChange,
  mode = "date",
  disabled = false,
  placeholder,
  ariaLabel,
  id,
  min,
  max,
}: DateTimePickerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // The text while typing; the last valid date shows again on leaving.
  const [draft, setDraft] = useState<string | null>(null);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const selected = parseValue(value, mode);
  const today = new Date();
  const language = document.documentElement.lang || undefined;
  const names = useMemo(() => calendarNames(language), [language]);
  const outside = (date: Date) => {
    const day = formatValue(date, "date");
    return (min !== undefined && day < min) || (max !== undefined && day > max);
  };
  // The cursor is the shown month, picked the chosen day until OK.
  const [cursor, setCursor] = useState<Date>(selected ?? today);
  const [picked, setPicked] = useState<Date>(selected ?? today);
  const [hour, setHour] = useState(selected?.getHours() ?? 0);
  const [minute, setMinute] = useState(selected?.getMinutes() ?? 0);

  useEffect(() => {
    if (selected) {
      setCursor(selected);
      setPicked(selected);
      setHour(selected.getHours());
      setMinute(selected.getMinutes());
    }
  }, [value, mode, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // The popover lives in a portal on <body> (fixed positioning):
  // no ancestor overflow-hidden/auto container (tables, panels,
  // scroll areas) can clip it anymore. Its position is derived
  // from the field rect on open, scroll and resize.
  const popoverRef = useRef<HTMLSpanElement | null>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number; up: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open || !rootRef.current) {
      setAnchor(null);
      return;
    }
    const place = () => {
      const field = rootRef.current?.querySelector<HTMLInputElement>("input");
      if (!field) return;
      const rect = field.getBoundingClientRect();
      const popHeight = popoverRef.current?.offsetHeight ?? 340;
      const up = window.innerHeight - rect.bottom < Math.min(popHeight + 8, 360);
      setAnchor({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 360)),
        top: up ? Math.max(8, rect.top - 4 - popHeight) : rect.bottom + 4,
        up,
      });
    };
    place();
    const id = window.requestAnimationFrame(place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const monthGrid = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const days: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i += 1) {
      const date = new Date(year, month, 1 - startOffset + i);
      days.push({ date, inMonth: date.getMonth() === month });
    }
    return days;
  }, [cursor]);

  const shiftMonth = (delta: number) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  const pickDay = (date: Date) => {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
    setDraft(null);
    setCursor(next);
    setPicked(next);
    if (mode === "date") {
      onChange(formatValue(next, mode));
      setOpen(false);
    }
  };

  const confirm = () => {
    const next = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate(), hour, minute);
    setDraft(null);
    onChange(formatValue(next, mode));
    setOpen(false);
  };

  const now = () => {
    setDraft(null);
    const current = new Date();
    setCursor(current);
    setPicked(current);
    setHour(current.getHours());
    setMinute(current.getMinutes());
    if (mode === "date") {
      onChange(formatValue(current, mode));
      setOpen(false);
    }
  };

  const marked = mode === "datetime" ? picked : selected;
  const isSelectedDay = (date: Date) => marked !== null && formatValue(date, "date") === formatValue(marked, "date");

  // Bring the chosen hour and minute into view.
  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelectorAll<HTMLElement>(".datetime-picker-times").forEach((list) => {
      const item = list.querySelector<HTMLElement>(".is-selected");
      if (item) list.scrollTop += item.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 2;
    });
  }, [open]);

  return (
    <span className={`datetime-picker${open ? " is-open" : ""}`} ref={rootRef}>
      <span className="datetime-picker-field">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={draft ?? displayValue(value, mode)}
          placeholder={placeholder ?? (mode === "datetime" ? t("datetime.placeholder_datetime") : t("datetime.placeholder_date"))}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup={mode === "datetime" ? "dialog" : "grid"}
          aria-expanded={open}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            if (!text.trim()) {
              onChange("");
              return;
            }
            const parsed = parseTyped(text, hour, minute);
            if (parsed) onChange(formatValue(parsed, mode));
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            setDraft(null);
            setOpen(false);
          }}
        />
        <span className="datetime-picker-icon" aria-hidden>
          <Icon name="calendar_month" aria-hidden />
        </span>
      </span>
      {open && createPortal(
        <span
          ref={popoverRef}
          className="datetime-picker-popover"
          role="dialog"
          aria-label={t("datetime.calendar")}
          style={anchor ? { left: anchor.left, top: anchor.top } : { visibility: "hidden" }}
        >
          <span className="datetime-picker-head">
            <button type="button" aria-label={t("datetime.previous_year")} onClick={() => shiftMonth(-12)}>«</button>
            <button type="button" aria-label={t("datetime.previous_month")} onClick={() => shiftMonth(-1)}>‹</button>
            <strong>{names.month.format(cursor)}</strong>
            <button type="button" aria-label={t("datetime.next_month")} onClick={() => shiftMonth(1)}>›</button>
            <button type="button" aria-label={t("datetime.next_year")} onClick={() => shiftMonth(12)}>»</button>
          </span>
          <span className="datetime-picker-body">
            <span className="datetime-picker-calendar">
              <span className="datetime-picker-weekdays">
                {names.weekdays.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </span>
              <span className="datetime-picker-days">
                {monthGrid.map(({ date, inMonth }) => (
                  <button
                    key={date.toISOString()}
                    type="button"
                    disabled={outside(date)}
                    className={`${inMonth ? "" : "is-outside"}${isSelectedDay(date) ? " is-selected" : ""}`}
                    onClick={() => pickDay(date)}
                  >
                    {date.getDate()}
                  </button>
                ))}
              </span>
            </span>
            {mode === "datetime" && (
              <span className="datetime-picker-time">
                <span className="datetime-picker-times" role="listbox" aria-label={t("datetime.hour")}>
                  {Array.from({ length: 24 }, (_, h) => (
                    <button
                      key={h}
                      type="button"
                      aria-selected={hour === h}
                      className={hour === h ? "is-selected" : ""}
                      onClick={() => setHour(h)}
                    >
                      {pad(h)}
                    </button>
                  ))}
                </span>
                <span className="datetime-picker-times" role="listbox" aria-label={t("datetime.minute")}>
                  {Array.from({ length: 60 }, (_, m) => (
                    <button
                      key={m}
                      type="button"
                      aria-selected={minute === m}
                      className={minute === m ? "is-selected" : ""}
                      onClick={() => setMinute(m)}
                    >
                      {pad(m)}
                    </button>
                  ))}
                </span>
              </span>
            )}
          </span>
          <span className="datetime-picker-foot">
            <button type="button" className="datetime-picker-now" disabled={outside(new Date())} onClick={now}>
              {t("datetime.now")}
            </button>
            {mode === "datetime" && (
              <button type="button" className="primary" disabled={outside(picked)} onClick={confirm}>
                {t("common.ok")}
              </button>
            )}
          </span>
        </span>,
        document.body,
      )}
    </span>
  );
}
