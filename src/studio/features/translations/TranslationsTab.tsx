import { STUDIO_LANGUAGES, loadStudioTranslations, useT } from "../../i18n";
import { Fragment, useEffect, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { listLanguages, type Language } from "../../../api/languages";
import { listTranslationDomains, listTranslations, type TranslationRow } from "../../../api/translations";
import { useAuthStore } from "../../auth/authStore";
import { Icon } from "../../ui/Icon";
import { uiConfirm } from "../../ui/dialogs";
import { messageOf } from "../../shared/messages";

interface Draft {
  key: string;
  language: string;
  text: string;
}

// RowEdit is the whole-row edit state: every visible language cell is
// editable at once and the save/discard buttons apply to the row.
interface RowEdit {
  key: string;
  column: string;
  values: Record<string, string>;
  original: Record<string, string>;
}

export function groupTranslations(rows: TranslationRow[]): Map<string, Map<string, string>> {
  const grouped = new Map<string, Map<string, string>>();
  for (const row of rows) {
    let languages = grouped.get(row.key);
    if (!languages) {
      languages = new Map();
      grouped.set(row.key, languages);
    }
    languages.set(row.language, row.text);
  }
  return grouped;
}

export function studioLanguages(rows: TranslationRow[]): Language[] {
  const codes = [...new Set([...STUDIO_LANGUAGES.map((item) => item.code), ...rows.map((row) => row.language)])];
  return codes.map((code) => ({
    code, name: STUDIO_LANGUAGES.find((item) => item.code === code)?.name ?? code,
    is_default: code === "en", active: true, fallbacks: [], is_mandatory: false,
  }));
}

// Shipped catalog rows of one domain: texts per key and language.
export function catalogIndex(rows: { domain: string; key: string; language: string; text: string }[], domain: string) {
  const byKey = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (row.domain !== domain) continue;
    let languages = byKey.get(row.key);
    if (!languages) {
      languages = new Map();
      byKey.set(row.key, languages);
    }
    languages.set(row.language, row.text);
  }
  return byKey;
}

export function TranslationsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const userLanguage = useAuthStore((state) => state.user?.language);
  const [translations, setTranslations] = useState<TranslationRow[]>([]);
  const [domain, setDomain] = useState("messages");
  const [domains, setDomains] = useState<string[]>(["messages", "studio"]);
  const [newDomain, setNewDomain] = useState("");
  const [languages, setLanguages] = useState<Language[]>([]);
  const [draft, setDraft] = useState<Draft>({ key: "", language: "", text: "" });
  const [editing, setEditing] = useState<RowEdit | null>(null);
  const [catalogs, setCatalogs] = useState<Map<string, Map<string, string>>>(new Map());
  const [hiddenLanguages, setHiddenLanguages] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedDomain, setLoadedDomain] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setTranslations(await listTranslations(undefined, domain));
  };

  useEffect(() => {
    let active = true;
    setLoadedDomain(null);
    setTranslations([]);
    setEditing(null);
    void Promise.all([listTranslations(undefined, domain), domain === "studio" ? Promise.resolve([]) : listLanguages()])
      .then(([rows, availableLanguages]) => {
        if (!active) return;
        if (domain === "studio") {
          availableLanguages = studioLanguages(rows);
        }
        setTranslations(rows);
        setLoadedDomain(domain);
        setLanguages(availableLanguages);
        const defaultLanguage = availableLanguages.find((language) => language.is_default)
          ?? availableLanguages[0];
        setDraft((current) => ({ ...current, language: defaultLanguage?.code ?? "" }));
      })
      .catch((err) => { if (active) setError(messageOf(err)); });
    return () => { active = false; };
  }, [domain]);

  useEffect(() => {
    void listTranslationDomains().then(setDomains).catch((err) => setError(messageOf(err)));
  }, []);

  // Shipped catalogs mark managed keys and provide the fallback text.
  useEffect(() => {
    let active = true;
    void apiFetch("/translations/catalogs")
      .then((response) => response.json())
      .then((rows: { domain: string; key: string; language: string; text: string }[]) => {
        if (active) setCatalogs(catalogIndex(rows ?? [], domain));
      })
      .catch(() => { if (active) setCatalogs(new Map()); });
    return () => { active = false; };
  }, [domain]);

  const beginEdit = (key: string, column: string) => {
    const values: Record<string, string> = {};
    const original: Record<string, string> = {};
    for (const code of visibleLanguages) {
      const text = grouped.get(key)?.get(code) ?? "";
      values[code] = text;
      original[code] = text;
    }
    setEditing({ key, column, values, original });
  };

  // saveRow writes every changed cell of the row (ReferenceCMS-style row
  // editing with one save action).
  const saveRow = async () => {
    if (!editing || loadedDomain !== domain) return;
    const changed = visibleLanguages
      .filter((code) => editing.values[code] !== editing.original[code])
      .map((code) => ({ language: code, text: editing.values[code] }));
    if (changed.length === 0) {
      setEditing(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      for (const cell of changed) {
        await apiFetch("/translations", {
          method: "POST",
          body: JSON.stringify({ domain, key: editing.key, language: cell.language, text: cell.text }),
        }, csrfToken ?? "");
      }
      setEditing(null);
      setNotice(t("translations.saved"));
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const upsert = async (value: Draft) => {
    if (loadedDomain !== domain) return;
    if (translations.some((row) => row.key === value.key.trim() && row.language === value.language)
      && !await uiConfirm(t("translations.duplicate_confirm", { key: value.key.trim() }), {
        title: t("translations.replace_title"),
        confirmLabel: "Ersetzen",
      })) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/translations", { method: "POST", body: JSON.stringify({ ...value, domain }) }, csrfToken ?? "");
      setNotice(t("translations.saved"));
      setDraft((current) => ({ ...current, key: "", text: "" }));
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (key: string) => {
    if (loadedDomain !== domain) return;
    if (catalogs.has(key)) {
      setError(t("translations.delete_blocked"));
      return;
    }
    if (!await uiConfirm(t("translations.delete_all_confirm", { key: key }), {
      title: t("translations.delete_title"),
      confirmLabel: t("common.delete"),
      danger: true,
    })) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/translations?domain=${encodeURIComponent(domain)}&key=${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken ?? "");
      setEditing(null);
      setNotice(t("translations.deleted", { key: key }));
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const reinstallCatalogs = async () => {
    if (!await uiConfirm(t("translations.catalogs_overwrite_confirm"), {
      title: t("translations.catalogs_update"),
      confirmLabel: t("translations.catalogs_update"),
    })) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiFetch("/translations/catalogs?overwrite=true", { method: "POST" }, csrfToken ?? "");
      const body = (await response.json()) as { installed?: number };
      setNotice(t("translations.catalogs_reinstalled", { count: body.installed ?? 0 }));
      await load();
      if (userLanguage) await loadStudioTranslations(userLanguage);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const exportFile = async (format: "csv" | "xliff") => {
    if (loadedDomain !== domain) return;
    setBusy(true);
    setError(null);
    try {
      const language = draft.language;
      const response = await apiFetch(
        `/translations/export?domain=${encodeURIComponent(domain)}&format=${format}${format === "xliff" ? `&language=${encodeURIComponent(language)}` : ""}`,
      );
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = match?.[1] ?? `tonkago-translations.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
      setNotice("Export heruntergeladen.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (file: File) => {
    if (loadedDomain !== domain) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await apiFetch(`/translations/import?domain=${encodeURIComponent(domain)}`, {
        method: "POST",
        body: form,
      }, csrfToken ?? undefined);
      const body = (await response.json()) as { imported?: number; skipped?: number };
      setNotice(t("translations.import_result", { imported: body.imported ?? 0, skipped: body.skipped ?? 0 }));
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      if (fileInput.current) {
        fileInput.current.value = "";
      }
    }
  };

  const grouped = groupTranslations(translations);
  const languageCodes = [...new Set([...languages.map((language) => language.code), ...translations.map((row) => row.language)])];
  const visibleLanguages = languageCodes.filter((language) => !hiddenLanguages.includes(language));
  const keys = [...grouped.keys()].filter((key) => key.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort();
  const languageName = (code: string) => languages.find((language) => language.code === code)?.name ?? code;

  return (
    <div className="translations-tab">
      <form className="translations-toolbar" onSubmit={(event) => {
        event.preventDefault();
        void upsert(draft);
      }}>
        <strong>{t("translations.new_entry")}</strong>
        <label>{t("translations.domain")}
          <select aria-label={t("translations.domain_select")} value={domain}
            disabled={busy || editing !== null}
            onChange={(event) => setDomain(event.target.value)}>
            {domains.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <input aria-label={t("translations.domain_new")} placeholder={t("translations.domain_bundle")} value={newDomain}
          disabled={busy || editing !== null} onChange={(event) => setNewDomain(event.target.value)} />
        <button type="button" disabled={busy || editing !== null || !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(newDomain)}
          onClick={() => {
            setDomains((current) => current.includes(newDomain) ? current : [...current, newDomain]);
            setDomain(newDomain);
            setNewDomain("");
          }}>{t("translations.choose_domain")}</button>
        <input aria-label={t("translations.new_key_aria")} placeholder={t("translations.key")} value={draft.key} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, key: event.target.value })} />
        <select aria-label={t("translations.language_aria")} value={draft.language} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, language: event.target.value })}>
          <option value="" disabled>{t("translations.pick_language")}</option>
          {languages.map((language) => <option key={language.code} value={language.code}>{language.name} ({language.code})</option>)}
        </select>
        <input aria-label={t("translations.new_text_aria")} placeholder={t("translations.text")} value={draft.text} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
        <button type="submit" disabled={busy || loadedDomain !== domain || !draft.language || editing !== null}><Icon name="add" aria-hidden /> {t("translations.add_button")}</button>
        <input type="search" aria-label={t("translations.search_aria")} placeholder={t("translations.search_key")} value={search} disabled={editing !== null}
          onChange={(event) => setSearch(event.target.value)} />
        <details className="translations-language-filter">
          <summary>{t("translations.toggle_languages")}</summary>
          <div>
            {languageCodes.map((code) => (
              <label key={code}>
                <input type="checkbox" checked={!hiddenLanguages.includes(code)} disabled={editing !== null} onChange={(event) => {
                  setHiddenLanguages((current) => event.target.checked
                    ? current.filter((item) => item !== code)
                    : [...current, code]);
                }} />
                {languageName(code)} ({code})
              </label>
            ))}
          </div>
        </details>
      </form>
      {error && <p role="alert" className="translations-message">{error}</p>}
      {notice && <p role="status" className="ok translations-message">{notice}</p>}
      <div className="translations-grid">
        <table>
          <thead><tr>
            <th>{t("translations.key")}</th>
            {visibleLanguages.map((code) => <th key={code} className={editing?.column === code ? "translations-column-active" : undefined}>
              {languageName(code)} <span>({code})</span>
            </th>)}
            <th>{t("common.actions")}</th>
          </tr></thead>
          <tbody>
            {keys.map((key) => {
              const isCatalog = catalogs.has(key);
              const rowEditing = editing?.key === key;
              return (
                <Fragment key={key}>
                  <tr className={rowEditing ? "translations-row-active" : undefined}>
                    <th scope="row">
                      {key}
                      {isCatalog && <span className="translations-catalog-badge">{t("translations.catalog_badge")}</span>}
                    </th>
                    {visibleLanguages.map((code) => {
                      const stored = grouped.get(key)?.get(code) ?? "";
                      const backup = !stored && isCatalog ? catalogs.get(key)?.get(code) ?? "" : "";
                      if (rowEditing) {
                        return <td key={code} className={editing.column === code ? "translations-cell-active" : undefined}>
                          <input aria-label={`${key} – ${languageName(code)}`}
                            value={editing.values[code]}
                            onChange={(event) => setEditing({ ...editing, values: { ...editing.values, [code]: event.target.value } })} />
                        </td>;
                      }
                      return <td key={code}>
                        <button type="button" className={`translations-cell${backup ? " translations-cell-backup" : ""}`}
                          disabled={busy} title={backup ? t("translations.catalog_backup") : undefined}
                          aria-label={t("translations.edit_cell", { key: key, language: languageName(code) })}
                          onClick={() => beginEdit(key, code)}>
                          {stored || backup || <span>{t("common.add")}</span>}
                        </button>
                      </td>;
                    })}
                    <td>
                      <button type="button" className="translations-delete" disabled={busy || rowEditing || isCatalog}
                        title={isCatalog ? t("translations.delete_blocked") : undefined}
                        aria-label={t("translations.delete_cell", { key: key })} onClick={() => void remove(key)}>
                        <Icon name="delete" />
                      </button>
                    </td>
                  </tr>
                  {rowEditing && <tr className="translations-row-edit">
                    <td colSpan={visibleLanguages.length + 2}>
                      <button type="button" className="primary" disabled={busy} onClick={() => void saveRow()}>{t("common.save")}</button>
                      <button type="button" disabled={busy} onClick={() => setEditing(null)}>{t("common.discard")}</button>
                    </td>
                  </tr>}
                </Fragment>
              );
            })}
            {keys.length === 0 && <tr><td colSpan={visibleLanguages.length + 2}>{t("translations.none_found")}</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="translations-footer">
        <div className="translations-io">
          <button type="button" disabled={busy || loadedDomain !== domain || editing !== null} onClick={() => void exportFile("csv")}>{t("translations.export_csv")}</button>
          <button type="button" disabled={busy || loadedDomain !== domain || !draft.language || editing !== null} onClick={() => void exportFile("xliff")}>
            {t("translations.export_xliff", { language: draft.language || t("translations.pick_language") })})
          </button>
          <label className="translations-import">
            <input ref={fileInput} type="file" accept=".csv,.xlf,.xliff,text/csv,application/x-xliff+xml"
              disabled={busy || loadedDomain !== domain || editing !== null} onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
              }} />
            {t("translations.import_csv_xliff")}
          </label>
          <button type="button" disabled={busy || editing !== null} onClick={() => void reinstallCatalogs()}>
            {t("translations.catalogs_update")}
          </button>
        </div>
        <span>{keys.length} {t("translations.key")}</span>
      </footer>
    </div>
  );
}
