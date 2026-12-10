// Language tab of the Verwaltungsbereich: create (ref empty) or edit a
// configured language.
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import { deleteLanguage, updateLanguage, createLanguage, listLanguages } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";

interface Props {
  code: string; // empty string creates a new language
}

// Predefined language presets (editor-style locale codes); the codes
// are fixed, the display name is free.
const LANGUAGE_PRESETS = [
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

export function LanguageTab({ code }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);

  const isNew = code === "";
  const [target, setTarget] = useState(code);
  const [name, setName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [active, setActive] = useState(true);
  // Fallbacks and the mandatory flag ride along unchanged: the update
  // replaces the whole row, so the language editor must not lose them.
  const [fallbacks, setFallbacks] = useState<string[]>([]);
  const [isMandatory, setIsMandatory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) {
      return;
    }
    void listLanguages()
      .then((languages) => {
        const found = languages.find((candidate) => candidate.code === code);
        if (found) {
          setName(found.name);
          setIsDefault(found.is_default);
          setActive(found.active);
          setFallbacks(found.fallbacks ?? []);
          setIsMandatory(found.is_mandatory);
        }
      })
      .catch((err) => setError(messageOf(err)));
  }, [code, isNew]);

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (isNew) {
        const created = await createLanguage(csrfToken ?? "", {
          code: target,
          name,
          is_default: isDefault,
          active,
          fallbacks: [],
          is_mandatory: false,
        });
        setNotice(t("languages.created", { name: created.name }));
        setDirty(activeKey, false);
        openTab({ kind: "language", title: created.name, ref: created.code });
        notifyTreeChanged();
        forceClose(activeKey);
      } else {
        await updateLanguage(csrfToken ?? "", target, {
          name,
          is_default: isDefault,
          active,
          fallbacks,
          is_mandatory: isMandatory,
        });
        setNotice(t("languages.saved"));
        setDirty(activeKey, false);
        notifyTreeChanged();
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteLanguage(csrfToken ?? "", target);
      setDirty(activeKey, false);
      openTab({ kind: "language-list", title: t("languages.title"), ref: 0 });
      forceClose(activeKey);
      notifyTreeChanged();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <div className="language-tab">
      <h2>{isNew ? t("languages.new") : t("languages.edit_title", { target: target })}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      {isNew && (
        <label>
          {t("languages.pick_language")}
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">{t("common.select_placeholder")}</option>
            {LANGUAGE_PRESETS.map((preset) => (
              <option key={preset.code} value={preset.code}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("common.name")}
        <input value={name} onChange={(event) => setName(event.target.value)} required />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        {t("languages.default")}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
        {t("languages.active")}
      </label>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void save()}>
          {t("common.save")}
        </button>
        {!isNew && !isDefault && (
          <button type="button" disabled={busy} onClick={() => void remove()}>
            {t("common.delete")}
          </button>
        )}
      </div>
      {isDefault && <p className="hint">{t("languages.default_delete_denied")}</p>}
    </div>
  );
}
