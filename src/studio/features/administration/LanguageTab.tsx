// Language tab of the Verwaltungsbereich: create (ref empty) or edit a
// configured language.
import { useI18nStore, useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { deleteLanguage, updateLanguage, createLanguage, listLanguages, type Language } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { LanguagePicker, LANGUAGE_PRESETS, languageFlagCode } from "../../ui/LanguagePicker";
import { FlagIcon } from "../../ui/FlagIcon";
import { languageName } from "../../ui/languageCodes";
import { apiFetch, apiJson } from "../../../api/client";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { uiConfirm } from "../../ui/dialogs";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { StudioSwitch } from "../../ui/StudioFormElements";

interface Props {
  code: string; // empty string creates a new language
  embedded?: boolean;
  onActions?: (actions: LanguageActions | null) => void;
  onCreated?: (code: string) => void;
  onDeleted?: () => void;
}

export interface LanguageActions {
  save: () => void;
  discard: () => void;
  exportLanguage: () => void;
  importLanguage: () => void;
  reloadLanguage: () => void;
  deleteLanguage: () => void;
  busy: boolean;
  canDelete: boolean;
}

export function LanguageTab({ code, embedded, onActions, onCreated, onDeleted }: Props) {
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
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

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
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [code, isNew, reloadNonce]);

  const save = async () => {
    setBusy(true);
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
        useToastStore.getState().push(t("languages.created", { name: created.name }), "success");
        setDirty(activeKey, false);
        notifyTreeChanged();
        if (embedded) {
          onCreated?.(created.code);
        } else {
          openTab({ kind: "language", title: created.name, ref: created.code });
          forceClose(activeKey);
        }
      } else {
        await updateLanguage(csrfToken ?? "", target, {
          name,
          is_default: isDefault,
          active,
          fallbacks,
          is_mandatory: isMandatory,
        });
        useToastStore.getState().push(t("languages.saved"), "success");
        setDirty(activeKey, false);
        notifyTreeChanged();
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await uiConfirm(t("languages.delete_confirm", { name: target }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      await deleteLanguage(csrfToken ?? "", target);
      setDirty(activeKey, false);
      notifyTreeChanged();
      if (embedded) {
        onDeleted?.();
      } else {
        openTab({ kind: "language-list", title: t("languages.title"), ref: 0 });
        forceClose(activeKey);
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
    }
  };

  const reloadLanguage = () => setReloadNonce((current) => current + 1);

  const exportLanguage = async () => {
    try {
      const response = await apiFetch(`/languages/${encodeURIComponent(target)}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `language-${target}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importLanguageFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { kind?: string; code?: string; name?: string };
      if (!parsed.code) {
        throw new Error(t("languages.import_invalid"));
      }
      const result = await apiJson<{ code: string; name: string }>("/languages/import", {
        method: "POST",
        body: JSON.stringify({
          kind: parsed.kind, code: parsed.code, name: parsed.name,
          is_default: (parsed as { is_default?: boolean }).is_default ?? false,
          active: (parsed as { active?: boolean }).active ?? true,
          fallbacks: (parsed as { fallbacks?: string[] }).fallbacks ?? [],
          is_mandatory: (parsed as { is_mandatory?: boolean }).is_mandatory ?? false,
        }),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("languages.import_done", { name: result.name }), "success");
      notifyTreeChanged();
      if (embedded) {
        onCreated?.(result.code);
      } else {
        openTab({ kind: "language", title: result.name, ref: result.code });
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: () => setReloadNonce((current) => current + 1),
      exportLanguage: () => void exportLanguage(),
      importLanguage: () => importInputRef.current?.click(),
      reloadLanguage,
      deleteLanguage: () => void remove(),
      busy,
      canDelete: !isNew && !isDefault,
    });
  });

  return (
    <div className="language-tab">
      <div className="studio-cards">
        <section className="studio-card">
          <header>
            {target ? <FlagIcon code={languageFlagCode(target)} /> : <Icon name="translate" aria-hidden />}
            <h4>{isNew ? t("languages.new") : languageName(target, locale)}</h4>
            {!isNew && <span className="studio-pill">{target}</span>}
            {isDefault && <span className="studio-pill is-primary">{t("settings.default_badge")}</span>}
          </header>
          <div className="studio-card-fields">
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("languages.pick_language")}</span>
              {isNew ? (
                <LanguagePicker
                  value={target}
                  onChange={(next) => {
                    setNewCode(next);
                    const preset = LANGUAGE_PRESETS.find((candidate) => candidate.code === next);
                    setName(preset ? preset.label : languageName(next, locale));
                  }}
                  languages={[]}
                  presets={LANGUAGE_PRESETS}
                  allLanguages
                  filterable={false}
                  placeholder={t("common.select_placeholder")}
                  ariaLabel={t("languages.pick_language")}
                />
              ) : (
                // The code is the page identity and stays fixed.
                <LanguagePicker
                  value={target}
                  disabled
                  languages={allLanguages}
                  presets={[]}
                  ariaLabel={t("languages.pick_language")}
                  onChange={() => undefined}
                />
              )}
            </label>
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("common.name")}</span>
              <input value={name} onChange={(event) => setName(event.target.value)} required placeholder={isNew ? undefined : languageName(target, locale)} />
              <span className="studio-field-hint">{t("languages.name_hint")}</span>
            </label>
          </div>
        </section>

        <section className="studio-card">
          <header>
            <Icon name="toggle_on" aria-hidden />
            <h4>{t("languages.status_title")}</h4>
          </header>
          <div className="studio-setting">
            <div>
              <strong>{t("languages.active")}</strong>
              <p className="hint">{t("languages.active_hint")}</p>
            </div>
            <StudioSwitch checked={active} ariaLabel={t("languages.active")} onChange={setActive} />
          </div>
          <div className="studio-setting">
            <div>
              <strong>{t("languages.default")}</strong>
              <p className="hint">{isDefault ? t("languages.default_delete_denied") : t("languages.default_hint")}</p>
            </div>
            <StudioSwitch checked={isDefault} ariaLabel={t("languages.default")} onChange={setIsDefault} />
          </div>
          <div className="studio-setting">
            <div>
              <strong>{t("settings.mandatory_language")}</strong>
              <p className="hint">{t("languages.mandatory_hint")}</p>
            </div>
            <StudioSwitch checked={isMandatory} ariaLabel={t("settings.mandatory_language")} onChange={setIsMandatory} />
          </div>
        </section>

        {!isNew && (
          <section className="studio-card is-wide">
            <header>
              <Icon name="alt_route" aria-hidden />
              <h4>{t("settings.fallbacks_label").replace(/:\s*$/, "")}</h4>
              <span className="studio-pill">{fallbacks.length}</span>
            </header>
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
            <p className="hint">{t("settings.fallbacks_hint")}</p>
          </section>
        )}
      </div>
      {embedded && (
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importLanguageFile(file);
          }}
        />
      )}
      {!embedded && (
        <div className="actions">
          <button type="button" disabled={busy} onClick={reloadLanguage} aria-label={t("common.reload")} title={t("common.reload")}>
            <Icon name="refresh" aria-hidden />
          </button>
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={busy}
            items={[
              { label: t("classes.export"), icon: "download", disabled: isNew, onClick: () => void exportLanguage() },
              { label: t("classes.import"), icon: "upload", disabled: busy, onClick: () => importInputRef.current?.click() },
            ]}
          />
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importLanguageFile(file);
            }}
          />
          <button type="button" disabled={busy} onClick={() => void save()}>
            {t("common.save")}
          </button>
          {!isNew && !isDefault && (
            <button type="button" disabled={busy} onClick={() => void remove()}>
              {t("common.delete")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
