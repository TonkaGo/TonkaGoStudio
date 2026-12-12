// CountryPicker: combobox-style country selector with flags, the
// form element for the country/countries field types (and reusable
// in custom forms). The search lives inside the field; typing
// filters, the list pops up below — arrow keys/Enter select,
// Escape/outside click closes. Values are ISO 3166-1 alpha-2 codes;
// country names come from Intl.DisplayNames in the studio UI
// language, with an English fallback. Flags are real SVGs from
// studio/ui/flags (lipis/flag-icons, MIT — see FlagIcon).
import { useMemo, useRef, useState } from "react";

import { t, useI18nStore } from "../i18n";
import { COUNTRY_CODES, countryName } from "./countries";
import { FlagIcon } from "./FlagIcon";
import { Icon } from "./Icon";
import { usePickerPopover } from "./PickerPopover";

export interface CountryPickerProps {
  /** Serialized field value: "CH" for single, JSON array for multiple. */
  value: string;
  onChange: (serialized: string) => void;
  multiple?: boolean;
  id?: string;
  disabled?: boolean;
}

function parseValue(raw: string, multiple: boolean): string[] {
  if (!raw) return [];
  if (!multiple) return [raw.toUpperCase()];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string").map((item) => item.toUpperCase());
    }
  } catch {
    // fall through: treat as invalid and show nothing selected
  }
  return [];
}

function serialize(codes: string[], multiple: boolean): string {
  return multiple ? JSON.stringify(codes) : codes[0] ?? "";
}

export function CountryPicker({ value, onChange, multiple = false, id, disabled = false }: CountryPickerProps) {
  const [query, setQuery] = useState("");
  const locale = useI18nStore((state) => state.language) || "en";
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selected = useMemo(() => parseValue(value, multiple), [value, multiple]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COUNTRY_CODES
      .map((code) => ({ code, name: countryName(code, locale) }))
      .filter((option) => !q || option.name.toLowerCase().includes(q) || option.code.toLowerCase() === q)
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [query, locale]);

  const popover = usePickerPopover(options.length);

  const toggle = (code: string) => {
    if (!multiple) {
      onChange(serialize([code], false));
      popover.close();
      setQuery("");
      inputRef.current?.focus();
      return;
    }
    const next = selected.includes(code)
      ? selected.filter((item) => item !== code)
      : [...selected, code];
    onChange(serialize(next, true));
    setQuery("");
    inputRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && popover.activeIndex >= 0 && options[popover.activeIndex]) {
      event.preventDefault();
      toggle(options[popover.activeIndex].code);
      return;
    }
    popover.inputProps.onKeyDown(event);
  };

  const display = selected.length === 0
    ? <span className="country-picker-placeholder">{t("countries.pick")}</span>
    : selected.map((code) => (
        <span key={code} className="country-chip">
          <FlagIcon code={code} /> {countryName(code, locale)}
          <span className="country-chip-code">({code})</span>
        </span>
      ));

  return (
    <div className="country-picker-root" ref={popover.rootRef}>
      <div className="country-picker" data-open={popover.open || undefined}>
        {display}
        <input
          ref={inputRef}
          id={id}
          type="search"
          className="country-picker-search-input"
          value={query}
          disabled={disabled}
          placeholder={t("countries.search_placeholder")}
          aria-label={t("countries.pick")}
          {...popover.inputProps}
          onChange={(event) => {
            setQuery(event.target.value);
            popover.inputProps.onChange(event);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="country-picker-toggle"
          disabled={disabled}
          tabIndex={-1}
          aria-hidden
          onClick={() => {
            popover.setOpen(!popover.open);
            inputRef.current?.focus();
          }}
        >
          <Icon name={popover.open ? "expand_less" : "expand_more"} aria-hidden />
        </button>
      </div>
      {popover.open && (
        <div className={`country-picker-popover${popover.opensUp ? " country-picker-popover-up" : ""}`} data-opens-up={popover.opensUp || undefined}>
          <ul className="country-picker-list" role="listbox" id={popover.listboxId} aria-multiselectable={multiple || undefined}>
            {options.map((option, index) => {
              const isSelected = selected.includes(option.code);
              const isActive = popover.activeIndex === index;
              return (
                <li key={option.code}>
                  <button
                    type="button"
                    id={popover.optionId(index)}
                    className={`country-picker-option${isSelected ? " country-picker-option-selected" : ""}${isActive ? " country-picker-option-active" : ""}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => popover.setActiveIndex(index)}
                    onClick={() => toggle(option.code)}
                  >
                    <FlagIcon code={option.code} />
                    <span className="country-picker-name">{option.name}</span>
                    <span className="muted">({option.code})</span>
                    {isSelected && <Icon name="check" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {options.length === 0 && <li className="muted country-picker-empty">{t("countries.none")}</li>}
          </ul>
          {multiple && (
            <div className="country-picker-footer">
              <button type="button" onClick={() => { popover.close(); inputRef.current?.focus(); }}>
                {t("common.done")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
