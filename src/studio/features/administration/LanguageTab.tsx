// Language tab of the Verwaltungsbereich: create (ref empty) or edit a
// configured language.
import { useI18nStore, useT } from "../../i18n";
import { useEffect, useState } from "react";

import { deleteLanguage, updateLanguage, createLanguage, listLanguages, type Language } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { LanguagePicker, LANGUAGE_PRESETS, languageFlagCode } from "../../ui/LanguagePicker";
import { FlagIcon } from "../../ui/FlagIcon";
import { languageName } from "../../ui/languageCodes";

interface Props {
  code: string; // empty string creates a new language
}

export function LanguageTab({ code }: Props) {
  const t = useT();
  const locale = useI18nStore((state) => state.language) || "en";
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);

  const isNew = code === "";
  const [newCode, setNewCode] = useState("");
  const target = isNew ? newCode : code;
  const [name, setName] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [active, setActive] = useState(true);
  // Fallbacks and the mandatory flag ride along unchanged: the update
  // replaces the whole row, so the language editor must not lose them.
  const [fallbacks, setFallbacks] = useState<string[]>([]);
  const [isMandatory, setIsMandatory] = useState(false);
  const [allLanguages, setAllLanguages] = useState<Language[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) {
      return;
    }
    void listLanguages()
      .then((languages) => {
        setAllLanguages(languages);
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
      <h2>{!isNew && <FlagIcon code={languageFlagCode(target)} />} {isNew ? t("languages.new") : t("languages.edit_title", { target: target })}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      {isNew && (
        <label>
          {t("languages.pick_language")}
          <LanguagePicker
            value={target}
            onChange={(code) => {
              setNewCode(code);
              const preset = LANGUAGE_PRESETS.find((candidate) => candidate.code === code);
              setName(preset ? preset.label : languageName(code, locale));
            }}
            languages={[]}
            presets={LANGUAGE_PRESETS}
            allLanguages
            filterable={false}
            placeholder={t("common.select_placeholder")}
            ariaLabel={t("languages.pick_language")}
          />
        </label>
      )}
      {!isNew && (
        <label>
          {/* The code itself is the page identity and stays fixed;
              picking a language only resets the display name to that
              language's canonical name (custom names stay editable
              in the field below). */}
          {t("languages.pick_language")}
          <LanguagePicker
            value={target}
            disabled
            languages={allLanguages}
            presets={[]}
            ariaLabel={t("languages.pick_language")}
            onChange={(code) => {
              const preset = LANGUAGE_PRESETS.find((candidate) => candidate.code === code);
              setName(preset ? preset.label : languageName(code, locale));
            }}
          />
        </label>
      )}
      <label>
        {t("common.name")}
        <input value={name} onChange={(event) => setName(event.target.value)} required placeholder={isNew ? undefined : languageName(target, locale)} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        {t("languages.default")}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
        {t("languages.active")}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={isMandatory} onChange={(event) => setIsMandatory(event.target.checked)} />
        {t("settings.mandatory_language")}
      </label>
      {!isNew && (
        <label>
          {t("settings.fallbacks_label")}
          <LanguagePicker
            multiple
            presets={[]}
            languages={allLanguages.filter(
              (candidate) => candidate.code !== target && (candidate.active || fallbacks.includes(candidate.code)),
            )}
            value={JSON.stringify(fallbacks)}
            ariaLabel={t("settings.fallbacks_label")}
            onChange={(serialized) => {
              try {
                const parsed: unknown = JSON.parse(serialized);
                setFallbacks(Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : []);
              } catch {
                setFallbacks([]);
              }
            }}
          />
        </label>
      )}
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
