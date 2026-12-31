// LanguagePicker: the one global language selector of the studio
// (editor-style, like the CountryPicker). A combobox field: the
// search lives inside the field, typing filters, the list pops up
// below with flag crests (FlagIcon) — arrow keys/Enter select,
// Escape/outside click closes. The "show all" toggle switches
// between the selectable (active, configured) languages and all
// languages including presets that can still be created. Used for
// the profile language, document settings, translation entry form
// and language creation — never build a second language select.
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { t, useI18nStore } from "../i18n";
import type { Language } from "../../api/languages";
import { countryName } from "./countries";
import { FlagIcon, languageRegionCode } from "./FlagIcon";
import { LANGUAGE_CODES, languageName } from "./languageCodes";
import { Icon } from "./Icon";
import { usePickerPopover } from "./PickerPopover";

export interface LanguagePreset {
  code: string;
  label: string;
}

/** Built-in presets offered when creating a new language. */
export const LANGUAGE_PRESETS: LanguagePreset[] = [
  { code: "de", label: "Deutsch (de)" },
  { code: "de_DE", label: "Deutsch Deutschland (de_DE)" },
  { code: "de_CH", label: "Deutsch Schweiz (de_CH)" },
  { code: "de_AT", label: "Deutsch Österreich (de_AT)" },
  { code: "fr", label: "Français (fr)" },
  { code: "fr_FR", label: "Français Frankreich (fr_FR)" },
  { code: "fr_CH", label: "Français Schweiz (fr_CH)" },
  { code: "en", label: "English (en)" },
  { code: "en_GB", label: "English United Kingdom (en_GB)" },
  { code: "en_US", label: "English United States (en_US)" },
  { code: "en_CH", label: "English Schweiz (en_CH)" },
  { code: "it", label: "Italiano (it)" },
  { code: "es", label: "Español (es)" },
  { code: "nl", label: "Nederlands (nl)" },
  { code: "pt", label: "Português (pt)" },
  { code: "pl", label: "Polski (pl)" },
  { code: "ru", label: "Русский (ru)" },
  { code: "zh", label: "中文 (zh)" },
  { code: "ja", label: "日本語 (ja)" },
];

/**
 * Flag crest code for a language: the region part after "_"
 * (de_CH → CH), else the language part as a country for the common
 * cases (de → DE, fr → FR). Rendering uses FlagIcon (real SVG).
 */
export function languageFlagCode(code: string): string {
  return languageRegionCode(code);
}

export interface LanguageChoice {
  code: string;
  name: string;
  /** True for configured languages that can be selected right away. */
  configured: boolean;
  /** True when inactive (shown only with "show all" when filterable). */
  inactive?: boolean;
}

export interface LanguagePickerProps {
  /**
   * Serialized value: one code ("" = none) or, with `multiple`,
   * a JSON array of codes (e.g. '["de","fr"]').
   */
  value: string;
  onChange: (code: string) => void;
  /** Allow selecting several languages (serialized as JSON array). */
  multiple?: boolean;
  /** Configured languages (from /languages); empty means presets only. */
  languages?: Language[];
  /** Show the "only selectable / show all" filter toggle. */
  filterable?: boolean;
  /**
   * Presets to offer in "show all" mode (default LANGUAGE_PRESETS).
   * With `allLanguages` the full ISO 639-1 set is offered instead.
   */
  presets?: LanguagePreset[];
  /**
   * Offer every ISO 639-1 language (190 codes) plus the regional
   * variants of the presets — used by language creation, where all
   * languages with their flag crests must be pickable.
   */
  allLanguages?: boolean;
  /** Custom placeholder when nothing is selected. */
  placeholder?: string;
  /** Texts for bundle pages, which have no studio catalog. */
  searchPlaceholder?: string;
  emptyLabel?: string;
  id?: string;
  disabled?: boolean;
  ariaLabel?: string;
  /** A small button for footers; the search moves into the opened list. */
  compact?: boolean;
}

/** From this many languages on the opened list of the button has a search. */
const COMPACT_SEARCH_FROM = 10;

function buildChoices(
  languages: Language[],
  presets: LanguagePreset[],
  showAll: boolean,
  filterable: boolean,
  allLanguages: boolean,
  locale: string,
): LanguageChoice[] {
  const byCode = new Map<string, LanguageChoice>();
  for (const language of languages) {
    byCode.set(language.code, {
      code: language.code,
      name: language.name,
      configured: true,
      inactive: !language.active,
    });
  }
  const choices: LanguageChoice[] = [];
  for (const choice of byCode.values()) {
    if (filterable && !showAll && choice.inactive) continue;
    choices.push(choice);
  }
  if (!filterable || showAll) {
    const extras = allLanguages
      ? [
          ...presets.map((preset) => ({ code: preset.code, label: preset.label })),
          ...LANGUAGE_CODES
            .filter((code) => !presets.some((preset) => preset.code === code))
            .map((code) => ({ code, label: `${languageName(code, locale)} (${code})` })),
        ]
      : presets;
    for (const preset of extras) {
      if (!byCode.has(preset.code)) {
        choices.push({ code: preset.code, name: preset.label, configured: false });
      }
    }
  }
  return choices;
}

export function LanguagePicker({
  value,
  onChange,
  multiple = false,
  languages = [],
  filterable = false,
  presets = LANGUAGE_PRESETS,
  allLanguages = false,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  id,
  disabled = false,
  ariaLabel,
  compact = false,
}: LanguagePickerProps) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const locale = useI18nStore((state) => state.language) || "en";
  const inputRef = useRef<HTMLInputElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const selectedCodes = useMemo(() => {
    if (!multiple) return value ? [value] : [];
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === "string");
      }
    } catch {
      // fall through: empty selection
    }
    return [];
  }, [value, multiple]);

  const nameFor = (code: string) => {
    const configured = languages.find((language) => language.code === code);
    if (configured) return configured.name;
    const preset = presets.find((candidate) => candidate.code === code);
    if (preset) return preset.label;
    const byLanguage = languageName(code, locale);
    if (byLanguage && byLanguage !== code) return byLanguage;
    return countryName(code.split(/[_-]/)[1] ?? code, locale) || code;
  };
  const selectedName = selectedCodes.map(nameFor).join(", ");

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return buildChoices(languages, presets, showAll, filterable, allLanguages, locale)
      .filter((choice) => !q
        || choice.name.toLowerCase().includes(q)
        || choice.code.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [languages, presets, showAll, filterable, allLanguages, query, locale]);

  const popover = usePickerPopover(options.length);

  const pick = (code: string) => {
    if (multiple) {
      const next = selectedCodes.includes(code)
        ? selectedCodes.filter((item) => item !== code)
        : [...selectedCodes, code];
      onChange(JSON.stringify(next));
      setQuery("");
      inputRef.current?.focus();
      return;
    }
    onChange(code);
    setQuery("");
    setShowAll(false);
    // Focus opens the list, so close it afterwards.
    (compact ? buttonRef : inputRef).current?.focus();
    popover.close();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" && popover.activeIndex >= 0 && options[popover.activeIndex]) {
      event.preventDefault();
      pick(options[popover.activeIndex].code);
      return;
    }
    if (event.key === "Escape" && compact) buttonRef.current?.focus();
    popover.inputProps.onKeyDown(event);
  };

  let display: ReactNode;
  if (selectedCodes.length === 0) {
    display = <span className="language-picker-placeholder">{placeholder ?? t("languages.pick_language")}</span>;
  } else if (multiple) {
    display = (
      <>
        {selectedCodes.map((code) => (
          <span key={code} className="language-chip">
            <FlagIcon code={languageFlagCode(code)} /> {nameFor(code)}
            <span className="muted">({code})</span>
          </span>
        ))}
      </>
    );
  } else {
    display = (
      <>
        <FlagIcon code={languageFlagCode(selectedCodes[0])} />
        <span className="language-picker-value-name">{selectedName}</span>
        <span className="muted">({selectedCodes[0]})</span>
      </>
    );
  }

  const label = ariaLabel ?? t("languages.pick_language");
  const searchInput = (
    <input
      ref={inputRef}
      id={id}
      type="search"
      className="language-picker-search-input"
      autoFocus={compact}
      value={query}
      disabled={disabled}
      placeholder={searchPlaceholder ?? t("languages.search_placeholder")}
      aria-label={label}
      {...popover.inputProps}
      onChange={(event) => {
        setQuery(event.target.value);
        popover.inputProps.onChange(event);
      }}
      onKeyDown={onKeyDown}
    />
  );
  const compactField = (
    <button
      ref={buttonRef}
      id={id}
      type="button"
      className="language-picker-button"
      disabled={disabled}
      role="combobox"
      aria-label={selectedName ? `${label}: ${selectedName}` : label}
      aria-haspopup="listbox"
      aria-expanded={popover.open}
      aria-controls={popover.listboxId}
      aria-activedescendant={popover.inputProps["aria-activedescendant"]}
      title={selectedName || label}
      onClick={() => popover.setOpen(!popover.open)}
      onKeyDown={onKeyDown}
    >
      {selectedCodes[0]
        ? <FlagIcon code={languageFlagCode(selectedCodes[0])} />
        : <Icon name="translate" aria-hidden />}
      <span className="language-picker-button-name">{selectedName || label}</span>
      <span className="language-picker-button-code">{selectedCodes[0]?.toUpperCase()}</span>
      <Icon name={popover.open ? "expand_less" : "expand_more"} aria-hidden />
    </button>
  );
  const hasListSearch = compact && (query !== "" || options.length >= COMPACT_SEARCH_FROM);

  return (
    <div className={`language-picker-root${compact ? " is-compact" : ""}`} ref={popover.rootRef}>
      {compact ? compactField : (
        <div className="language-picker" data-open={popover.open || undefined}>
          {display}
          {searchInput}
          <button
            type="button"
            className="language-picker-toggle"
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
      )}
      {popover.open && (
        <div className={`language-picker-popover${popover.opensUp ? " language-picker-popover-up" : ""}`} data-opens-up={popover.opensUp || undefined}>
          {hasListSearch && searchInput}
          {filterable && (
            <div className="language-picker-filter">
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={showAll}
                  onChange={(event) => setShowAll(event.target.checked)}
                />
                {t("languages.show_all")}
              </label>
              <span className="hint">{t("languages.show_all_hint")}</span>
            </div>
          )}
          <ul className="language-picker-list" role="listbox" id={popover.listboxId}>
            {options.map((option, index) => {
              const isSelected = selectedCodes.includes(option.code);
              const isActive = popover.activeIndex === index;
              return (
                <li key={option.code}>
                  <button
                    type="button"
                    id={popover.optionId(index)}
                    className={`language-picker-option${isSelected ? " language-picker-option-selected" : ""}${isActive ? " language-picker-option-active" : ""}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => popover.setActiveIndex(index)}
                    onClick={() => pick(option.code)}
                  >
                    <FlagIcon code={languageFlagCode(option.code)} />
                    <span className="language-picker-name">{option.name}</span>
                    <span className="muted">({option.code})</span>
                    {!option.configured && <span className="hint">{t("languages.preset_badge")}</span>}
                    {option.inactive && <span className="hint">{t("languages.inactive_badge")}</span>}
                    {isSelected && <Icon name="check" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {options.length === 0 && <li className="muted language-picker-empty">{emptyLabel ?? t("languages.none")}</li>}
          </ul>
          {multiple && (
            <div className="language-picker-popover-footer">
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
