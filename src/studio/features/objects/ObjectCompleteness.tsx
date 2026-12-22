import { useId, useLayoutEffect, useRef, useState } from "react";
import type { LanguageCompleteness } from "../../../api/types";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";

// completenessOf picks the percent to show for one language; without a
// matching language the lowest value counts.
export function completenessOf(values: Record<string, number> | null | undefined, language: string): number | null {
  if (!values) return null;
  const all = Object.values(values);
  return values[language] ?? values[""] ?? (all.length > 0 ? Math.min(...all) : null);
}

export function CompletenessPill({ percent, title }: { percent: number; title?: string }) {
  return <span className={`studio-pill${percent === 100 ? " is-success" : ""}`} title={title}>{percent} %</span>;
}

// ObjectCompleteness shows the saved state per language and, opened, the
// fields that are empty or break a rule.
export function ObjectCompleteness({ entries, labelOf }: {
  entries: LanguageCompleteness[];
  labelOf: (field: string) => string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const button = trigger.current;
    const popup = panel.current;
    if (!open || !button || !popup) return;
    const topLayer = typeof popup.showPopover === "function";
    if (topLayer) {
      popup.setAttribute("popover", "manual");
      popup.showPopover();
    }
    const align = () => {
      const rect = button.getBoundingClientRect();
      const width = popup.offsetWidth;
      const left = Math.max(8, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - 8));
      popup.style.left = `${topLayer ? left : left - rect.left}px`;
      if (topLayer) popup.style.bottom = `${window.innerHeight - rect.top + 8}px`;
      popup.style.maxHeight = `${Math.max(0, rect.top - 16)}px`;
    };
    const dismiss = (event: PointerEvent) => {
      if (!button.parentElement?.contains(event.target as Node)) setOpen(false);
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(popup);
    window.addEventListener("resize", align);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      popup.hidePopover?.();
      observer.disconnect();
      window.removeEventListener("resize", align);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [open]);

  if (entries.length === 0) return null;
  const complete = entries.every(entry => entry.percent === 100);
  const label = t("objects.completeness");
  const status = entries.map(entry => `${entry.language.toUpperCase() || t("common.all")} ${entry.percent}%`).join(", ");
  return (
    <div className="document-more-menu object-completeness"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button type="button" ref={trigger} className={complete ? "is-complete" : "is-incomplete"}
        title={label} aria-label={`${label}: ${status}`} aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}>
        <Icon name={complete ? "check_circle" : "error"} aria-hidden />
      </button>
      <div hidden={!open} id={id} ref={panel} className="document-more-popover" role="region" aria-label={label} tabIndex={0}>
        <strong>{label}</strong>
        <p className="hint">{t("objects.completeness_hint")}</p>
        {entries.map(entry => (
          <section key={entry.language}>
            <header>
              <b>{entry.language.toUpperCase() || t("common.all")}</b>
              <small>{entry.filled}/{entry.total}</small>
              <CompletenessPill percent={entry.percent} />
            </header>
            <progress aria-label={entry.language || t("common.all")} max={100} value={entry.percent} />
            {entry.missing.length > 0 && <p>{t("objects.completeness_missing")}: {entry.missing.map(labelOf).join(", ")}</p>}
            {entry.invalid.length > 0 && <p>{t("objects.completeness_invalid")}: {entry.invalid.map(labelOf).join(", ")}</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
