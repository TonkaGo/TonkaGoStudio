import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { fixedOrigin } from "./fixedOrigin";
import { Icon } from "./Icon";

// StudioSelect: the one global select of the studio (editor-style
// dropdown with rich options). It accepts the following field
// contract — value/onChange as strings, disabled, required, name
// (hidden input for form submission), id — and adds:
// label + description rows, optional search filter, keyboard
// navigation (arrows/enter/escape/home/end/page) and type-ahead.
// Required is announced on the trigger. The host validates the value.
export interface StudioSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface StudioSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: StudioSelectOption[];
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  missingLabel?: string;
  searchable?: boolean;
  className?: string;
}

export function StudioSelect({
  value,
  onChange,
  options,
  disabled = false,
  required = false,
  name,
  id,
  ariaLabel,
  placeholder,
  missingLabel,
  searchable = false,
  className = "",
}: StudioSelectProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number; width: number } | null>(null);
  const popoverRef = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    if (!open || !rootRef.current) {
      setAnchor(null);
      return;
    }
    const place = () => {
      const trigger = rootRef.current?.querySelector<HTMLButtonElement>(".studio-select-trigger");
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const popHeight = popoverRef.current?.offsetHeight ?? 280;
      const width = Math.max(rect.width, 180);
      // Dialogs and other filtered parents are the origin of fixed positions,
      // not the window.
      const origin = fixedOrigin(popoverRef.current);
      const up = window.innerHeight - rect.bottom < Math.min(popHeight + 8, 320);
      setAnchor({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(360, width + 8))) - origin.left,
        top: (up ? Math.max(8, rect.top - 4 - popHeight) : rect.bottom + 4) - origin.top,
        width,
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
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const generatedID = useId();
  const fieldID = id ?? generatedID;

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery("");
    }
  }, [disabled]);

  const filtered = searchable && query
    ? options.filter((option) =>
        `${option.label} ${option.description ?? ""}`.toLowerCase().includes(query.toLowerCase()),
      )
    : options;
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      const inside =
        (rootRef.current?.contains(target) ?? false) ||
        (popoverRef.current?.contains(target) ?? false);
      if (!inside) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
    if (open) {
      const index = filtered.findIndex((option) => option.value === value);
      setHighlight(index >= 0 ? index : 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlight}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, open]);

  const choose = (option: StudioSelectOption) => {
    if (disabled || option.disabled) return;
    rootRef.current?.querySelector("button")?.focus();
    if (option.value !== value) onChange(option.value);
    setOpen(false);
    setQuery("");
  };

  const move = (delta: number) => {
    setHighlight((current) => {
      if (filtered.length === 0) return 0;
      let next = current + delta;
      if (next < 0) next = 0;
      if (next > filtered.length - 1) next = filtered.length - 1;
      // Skip disabled options in the direction of travel.
      while (next >= 0 && next < filtered.length && filtered[next].disabled) {
        next += Math.sign(delta);
      }
      return next < 0 || next >= filtered.length ? current : next;
    });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) setOpen(true);
        else move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) move(-1);
        break;
      case "Home":
        if (open) { event.preventDefault(); setHighlight(0); }
        break;
      case "End":
        if (open) { event.preventDefault(); setHighlight(filtered.length - 1); }
        break;
      case "PageDown":
        if (open) { event.preventDefault(); move(10); }
        break;
      case "PageUp":
        if (open) { event.preventDefault(); move(-10); }
        break;
      case "Enter":
      case " ":
        if (event.key === " " && event.target === searchRef.current) return;
        if (open) {
          event.preventDefault();
          const option = filtered[highlight];
          if (option) choose(option);
        } else if (event.key === "Enter") {
          event.preventDefault();
          setOpen(true);
        }
        break;
      case "Tab":
        setOpen(false);
        setQuery("");
        break;
      case "Escape":
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          setQuery("");
          rootRef.current?.querySelector("button")?.focus();
        }
        break;
      default:
        if (!searchable && event.key.length === 1 && open) {
          const letter = event.key.toLowerCase();
          const start = filtered.findIndex(
            (option, index) => index > highlight && option.label.toLowerCase().startsWith(letter),
          );
          if (start >= 0) setHighlight(start);
        }
    }
  };

  return (
    <span
      ref={rootRef}
      className={`studio-select ${className}${open ? " is-open" : ""}`}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        id={fieldID}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${fieldID}-options` : undefined}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        className="studio-select-trigger"
        onClick={() => {
          if (disabled) return;
          setOpen((current) => !current);
        }}
      >
        <span className={selected || !value ? "studio-select-value" : "studio-select-value is-missing"}>
          {selected ? selected.label : value && missingLabel ? `${value} (${missingLabel})` : (placeholder ?? "—")}
        </span>
        <Icon name={open ? "keyboard_arrow_up" : "keyboard_arrow_down"} aria-hidden />
      </button>
      {name !== undefined && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
      {open && !disabled && (
        <span
          ref={popoverRef}
          className="studio-select-popover"
          style={anchor ? { left: anchor.left, top: anchor.top, minWidth: anchor.width } : { left: 0, top: 0, visibility: "hidden" }}
        >
          {searchable && (
            <input
              ref={searchRef}
              type="search"
              className="studio-select-search"
              value={query}
              placeholder={placeholder}
              aria-label={ariaLabel}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlight(0);
              }}
              onKeyDown={(event) => {
                if (!["ArrowUp", "ArrowDown", "Enter", "Escape", "Tab"].includes(event.key)) event.stopPropagation();
              }}
            />
          )}
          <ul
            ref={listRef}
            id={`${fieldID}-options`}
            role="listbox"
            aria-labelledby={fieldID}
            className="studio-select-list"
          >
            {filtered.map((option, index) => (
              <li
                key={option.value}
                role="option"
                data-index={index}
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                className={`studio-select-option${index === highlight ? " is-highlighted" : ""}${option.value === value ? " is-selected" : ""}${option.disabled ? " is-disabled" : ""}`}
                onMouseEnter={() => setHighlight(index)}
                onClick={(event) => { event.preventDefault(); choose(option); }}
              >
                <span className="studio-select-option-main">
                  <span className="studio-select-option-label" title={option.label}>{option.label}</span>
                  {option.description && (
                    <span className="studio-select-option-description">{option.description}</span>
                  )}
                </span>
                {option.value === value && <Icon name="check" aria-hidden />}
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="studio-select-empty" aria-disabled="true">—</li>
            )}
          </ul>
        </span>
      )}
    </span>
  );
}
