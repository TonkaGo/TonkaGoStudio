// LanguagePicker: the one global language selector of the studio
// (editor-style, like the CountryPicker). A button with the flag
// crest (regional-indicator emoji from the language's region part)
// and the localized name opens a modal with search; the filter
// toggle switches between the selectable (active, configured)
// languages and all languages including presets that can still be
// created. Used for the profile language, document settings,
// translation entry form and language creation — never build a
// second language select.
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import { t, useI18nStore } from "../i18n";
import type { Language } from "../../api/languages";
import { countryName } from "./countries";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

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
 * Flag crest for a language code: the region part after "_" (de_CH →
 * 🇨🇭), else the language part as a country for the common cases
 * (de → 🇩🇪, fr → 🇫🇷), else empty.
 */
export function languageFlag(code: string): string {
  const parts = code.split(/[_-]/);
  const region = (parts[1] ?? parts[0] ?? "").toUpperCase();
  if (region.length !== 2) return "";
  const base = 0x1f1e6;
  try {
    return String.fromCodePoint(base + region.charCodeAt(0) - 65, base + region.charCodeAt(1) - 65);
  } catch {
    return "";
  }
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
  /** Serialized language code ("" = none selected). */
  value: string;
  onChange: (code: string) => void;
  /** Configured languages (from /languages); empty means presets only. */
  languages?: Language[];
  /** Show the "only selectable / show all" filter toggle. */
  filterable?: boolean;
  /** Presets to offer in "show all" mode (default LANGUAGE_PRESETS). */
  presets?: LanguagePreset[];
  /** Custom placeholder when nothing is selected. */
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

function buildChoices(
  languages: Language[],
  presets: LanguagePreset[],
  showAll: boolean,
  filterable: boolean,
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
    for (const preset of presets) {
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
  languages = [],
  filterable = false,
  presets = LANGUAGE_PRESETS,
  placeholder,
  id,
  disabled = false,
  ariaLabel,
}: LanguagePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const locale = useI18nStore((state) => state.language) || "en";

  const selectedName = useMemo(() => {
    const configured = languages.find((language) => language.code === value);
    if (configured) return configured.name;
    const preset = presets.find((candidate) => candidate.code === value);
    if (preset) return preset.label;
    return value ? countryName(value.split(/[_-]/)[1] ?? value, locale) || value : "";
  }, [value, languages, presets, locale]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return buildChoices(languages, presets, showAll, filterable)
      .filter((choice) => !q
        || choice.name.toLowerCase().includes(q)
        || choice.code.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [languages, presets, showAll, filterable, query, locale]);

  const pick = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery("");
    setShowAll(false);
  };

  let display: ReactNode;
  if (!value) {
    display = <span className="language-picker-placeholder">{placeholder ?? t("languages.pick_language")}</span>;
  } else {
    display = (
      <>
        <span aria-hidden>{languageFlag(value)}</span>
        <span>{selectedName}</span>
        <span className="muted">({value})</span>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        id={id}
        className="language-picker"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={ariaLabel ?? t("languages.pick_language")}
      >
        {display}
        <Icon name="expand_more" aria-hidden />
      </button>
      {open && (
        <Modal title={t("languages.pick_language")} onClose={() => setOpen(false)}>
          <div className="language-picker-search">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("languages.search_placeholder")}
              aria-label={t("languages.search")}
              autoFocus
            />
          </div>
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
          <ul className="language-picker-list" role="listbox">
            {options.map((option) => {
              const isSelected = value === option.code;
              return (
                <li key={option.code}>
                  <button
                    type="button"
                    className={`language-picker-option${isSelected ? " language-picker-option-selected" : ""}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => pick(option.code)}
                  >
                    <span aria-hidden>{languageFlag(option.code)}</span>
                    <span className="language-picker-name">{option.name}</span>
                    <span className="muted">({option.code})</span>
                    {!option.configured && <span className="hint">{t("languages.preset_badge")}</span>}
                    {option.inactive && <span className="hint">{t("languages.inactive_badge")}</span>}
                    {isSelected && <Icon name="check" aria-hidden />}
                  </button>
                </li>
              );
            })}
            {options.length === 0 && <li className="muted language-picker-empty">{t("languages.none")}</li>}
          </ul>
        </Modal>
      )}
    </>
  );
}
