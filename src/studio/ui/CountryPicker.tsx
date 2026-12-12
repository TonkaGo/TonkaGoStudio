// CountryPicker: searchable country selector with flags, the form
// element for the country/countries field types (and reusable in
// custom forms). Values are ISO 3166-1 alpha-2 codes; country names
// come from Intl.DisplayNames in the studio UI language, with an
// English fallback. Flags are regional-indicator emoji (no assets).
import { useMemo, useState } from "react";

import { t, useI18nStore } from "../i18n";
import { COUNTRY_CODES, countryFlag, countryName } from "./countries";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const locale = useI18nStore((state) => state.language) || "en";
  const selected = useMemo(() => parseValue(value, multiple), [value, multiple]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COUNTRY_CODES
      .map((code) => ({ code, name: countryName(code, locale), flag: countryFlag(code) }))
      .filter((option) => !q || option.name.toLowerCase().includes(q) || option.code.toLowerCase() === q)
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [query, locale]);

  const toggle = (code: string) => {
    if (!multiple) {
      onChange(serialize([code], false));
      setOpen(false);
      return;
    }
    const next = selected.includes(code)
      ? selected.filter((item) => item !== code)
      : [...selected, code];
    onChange(serialize(next, true));
    setQuery("");
  };

  const display = selected.length === 0
    ? <span className="country-picker-placeholder">{t("countries.pick")}</span>
    : selected.map((code) => (
        <span key={code} className="country-chip">
          <span aria-hidden>{countryFlag(code)}</span> {countryName(code, locale)}
          <span className="country-chip-code">({code})</span>
        </span>
      ));

  return (
    <>
      <button
        type="button"
        id={id}
        className="country-picker"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={t("countries.pick")}
      >
        {display}
        <Icon name="expand_more" aria-hidden />
      </button>
      {open && (
        <Modal title={t(multiple ? "countries.title_multi" : "countries.title_single")} onClose={() => setOpen(false)}
          footer={multiple ? (
            <>
              <button type="button" onClick={() => setOpen(false)}>{t("common.done")}</button>
            </>
          ) : undefined}>
          <div className="country-picker-search">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("countries.search_placeholder")}
              aria-label={t("countries.search")}
              autoFocus
            />
          </div>
          <ul className="country-picker-list" role="listbox" aria-multiselectable={multiple || undefined}>
            {options.map((option) => {
              const isSelected = selected.includes(option.code);
              return (
                <li key={option.code}>
                  <button
                    type="button"
                    className={`country-picker-option${isSelected ? " country-picker-option-selected" : ""}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggle(option.code)}
                  >
                    <span aria-hidden>{option.flag}</span>
                    <span className="country-picker-name">{option.name}</span>
                    <span className="muted">({option.code})</span>
                    {isSelected && <Icon name="check" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {options.length === 0 && <li className="muted country-picker-empty">{t("countries.none")}</li>}
          </ul>
        </Modal>
      )}
    </>
  );
}
