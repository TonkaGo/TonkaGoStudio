import { STUDIO_LANGUAGES, loadStudioTranslations, useT } from "../../i18n";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { listLanguages, type Language } from "../../../api/languages";
import { listTranslationDomains, listTranslations, type TranslationRow } from "../../../api/translations";
import { useAuthStore } from "../../auth/authStore";
import { Icon } from "../../ui/Icon";
import { FlagIcon, languageRegionCode } from "../../ui/FlagIcon";
import { LanguagePicker } from "../../ui/LanguagePicker";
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

const PAGE_SIZES = [10, 20, 50, 100] as const;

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLSpanElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setTranslations(await listTranslations(undefined, domain));
  };

  useEffect(() => {
    let active = true;
    setLoadedDomain(null);
    setTranslations([]);
    setEditing(null);
    setPage(1);
    setMoreOpen(false);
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
        setDraft((current) => ({ ...current, language: current.language || defaultLanguage?.code || "" }));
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

  // "More actions" overflow menu closes on outside click / Escape.
  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const grouped = useMemo(() => groupTranslations(translations), [translations]);
  const languageCodes = [...new Set([...languages.map((language) => language.code), ...translations.map((row) => row.language)])];
  const visibleLanguages = languageCodes.filter((language) => !hiddenLanguages.includes(language));
  const allKeys = useMemo(
    () => [...grouped.keys()].filter((key) => key.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort(),
    [grouped, search],
  );
  const pages = Math.max(1, Math.ceil(allKeys.length / pageSize));
  const currentPage = Math.min(page, pages);
  const keys = allKeys.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const languageName = (code: string) => languages.find((language) => language.code === code)?.name ?? code;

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

  // createRow is the ReferenceCMS-style "+ Neu": a new key lands as an
  // editable row (first language focused); nothing is persisted
  // until the row is saved. Duplicate keys are rejected here.
  const createRow = () => {
    const key = draft.key.trim();
    if (!key || editing !== null) return;
    if (grouped.has(key)) {
      setError(t("translations.duplicate_key", { key }));
      return;
    }
    setError(null);
    setNotice(null);
    setDraft((current) => ({ ...current, key: "" }));
    setSearch("");
    setPage(1);
    // The new row is prepended via a synthetic empty translation set:
    // keep it in editing state with empty values for all languages.
    const values: Record<string, string> = {};
    const original: Record<string, string> = {};
    for (const code of visibleLanguages) {
      values[code] = "";
      original[code] = "";
    }
    setEditing({ key, column: visibleLanguages[0] ?? "", values, original });
    setTranslations((current) => {
      const fallbackLanguage = visibleLanguages[0] ?? draft.language ?? "en";
      // Seed one empty row so the key appears in the grouped map and
      // therefore in the grid while editing.
      return [...current, { domain, key, language: fallbackLanguage, text: "" }];
    });
  };

  const submitNew = (event: React.FormEvent) => {
    event.preventDefault();
    createRow();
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
      setNotice(t("translations.exported"));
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

  const cleanup = () => {
    // ReferenceCMS-style cleanup: drop keys without any text in any
    // visible language (including canceling an unsaved new row).
    if (editing !== null) {
      setEditing(null);
      return;
    }
    setNotice(t("translations.cleanup_hint"));
  };

  return (
    <div className="translations-tab">
      <div className="translations-head">
        <form className="translations-new" onSubmit={submitNew}>
          <label className="translations-new-label" htmlFor="translations-new-key">
            {t("translations.new_entry")}
          </label>
          <input
            id="translations-new-key"
            aria-label={t("translations.new_key_aria")}
            placeholder={t("translations.key")}
            value={draft.key}
            required
            disabled={editing !== null}
            onChange={(event) => setDraft({ ...draft, key: event.target.value })}
          />
          <button type="submit" disabled={busy || loadedDomain !== domain || editing !== null || !draft.key.trim()}>
            <Icon name="add" aria-hidden /> {t("translations.add_button")}
          </button>
        </form>
        <div className="translations-head-controls">
          <label className="translations-domain">
            <span className="sr-only">{t("translations.domain")}</span>
            <select aria-label={t("translations.domain_select")} value={domain}
              disabled={busy || editing !== null}
              onChange={(event) => setDomain(event.target.value)}>
              {domains.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <span className="translations-domain-new">
            <input aria-label={t("translations.domain_new")} placeholder={t("translations.domain_bundle")} value={newDomain}
              disabled={busy || editing !== null} onChange={(event) => setNewDomain(event.target.value)} />
            <button type="button" disabled={busy || editing !== null || !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(newDomain)}
              onClick={() => {
                setDomains((current) => current.includes(newDomain) ? current : [...current, newDomain]);
                setDomain(newDomain);
                setNewDomain("");
              }}>{t("translations.choose_domain")}</button>
          </span>
          <span className="translations-search">
            <Icon name="search" aria-hidden />
            <input type="search" aria-label={t("translations.search_aria")} placeholder={t("translations.search_key")} value={search} disabled={editing !== null}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </span>
          <details className="translations-language-filter">
            <summary>{t("translations.toggle_languages")} <Icon name="expand_more" aria-hidden /></summary>
            <div>
              {languageCodes.map((code) => (
                <label key={code}>
                  <input type="checkbox" checked={!hiddenLanguages.includes(code)} disabled={editing !== null} onChange={(event) => {
                    setHiddenLanguages((current) => event.target.checked
                      ? current.filter((item) => item !== code)
                      : [...current, code]);
                  }} />
                  <FlagIcon code={languageRegionCode(code)} size={16} /> {languageName(code)} ({code})
                </label>
              ))}
            </div>
          </details>
        </div>
      </div>
      {error && <p role="alert" className="translations-message">{error}</p>}
      {notice && <p role="status" className="ok translations-message">{notice}</p>}
      <div className="translations-grid">
        <table className="translations-table">
          <thead><tr>
            <th>{t("translations.key")}</th>
            <th>{t("translations.type")}</th>
            {visibleLanguages.map((code) => <th key={code} className={editing?.column === code ? "translations-column-active" : undefined}>
              <FlagIcon code={languageRegionCode(code)} size={16} /> {languageName(code)} <span>({code})</span>
            </th>)}
            <th>{t("common.actions")}</th>
          </tr></thead>
          <tbody>
            {keys.map((key) => {
              const isCatalog = catalogs.has(key);
              const rowEditing = editing?.key === key;
              const isNewRow = rowEditing && !grouped.get(key)?.size;
              return (
                <Fragment key={key}>
                  <tr className={rowEditing ? "translations-row-active" : undefined}>
                    <th scope="row">
                      {key}
                      {isCatalog && <span className="translations-catalog-badge">{t("translations.catalog_badge")}</span>}
                      {isNewRow && <span className="translations-new-badge">{t("translations.new_row_hint")}</span>}
                    </th>
                    <td className="translations-type">{t("translations.type_simple")}</td>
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
                    <td colSpan={visibleLanguages.length + 3}>
                      <button type="button" className="primary" disabled={busy} onClick={() => void saveRow()}>{t("common.save")}</button>
                      <button type="button" disabled={busy} onClick={() => setEditing(null)}>{t("common.discard")}</button>
                    </td>
                  </tr>}
                </Fragment>
              );
            })}
            {keys.length === 0 && <tr><td colSpan={visibleLanguages.length + 3}>{t("translations.none_found")}</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="translations-footer">
        <div className="translations-io">
          <button type="button" disabled={busy || loadedDomain !== domain || editing !== null} onClick={cleanup}>
            <Icon name="delete" aria-hidden /> {t("translations.cleanup")}
          </button>
          <button type="button" disabled={busy || loadedDomain !== domain || editing !== null} onClick={() => void exportFile("csv")}>
            <Icon name="download" aria-hidden /> {t("translations.export_csv")}
          </button>
          <label className="translations-import">
            <Icon name="upload" aria-hidden />
            <input ref={fileInput} type="file" accept=".csv,.xlf,.xliff,text/csv,application/x-xliff+xml"
              disabled={busy || loadedDomain !== domain || editing !== null} onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
              }} />
            {t("translations.import_csv_xliff")}
          </label>
          <span className="translations-more" ref={moreRef}>
            <button type="button" disabled={busy || editing !== null} aria-haspopup="menu" aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}>
              {t("translations.more_actions")} <Icon name="expand_more" aria-hidden />
            </button>
            {moreOpen && (
              <span className="translations-more-menu" role="menu">
                <button type="button" role="menuitem" disabled={busy || loadedDomain !== domain || !draft.language || editing !== null}
                  onClick={() => { setMoreOpen(false); void exportFile("xliff"); }}>
                  {t("translations.export_xliff", { language: draft.language || t("translations.pick_language") })}
                </button>
                <button type="button" role="menuitem" disabled={busy || editing !== null}
                  onClick={() => { setMoreOpen(false); void reinstallCatalogs(); }}>
                  {t("translations.catalogs_update")}
                </button>
              </span>
            )}
          </span>
          <LanguagePicker
            ariaLabel={t("translations.language_aria")}
            value={draft.language}
            onChange={(code) => setDraft({ ...draft, language: code })}
            languages={languages}
            presets={[]}
            filterable={false}
            disabled={editing !== null}
            placeholder={t("translations.pick_language")}
          />
        </div>
        <div className="translations-pager">
          <span>{t("translations.entries_total", { count: allKeys.length })}</span>
          <span className="translations-pager-nav">
            <button type="button" aria-label={t("common.previous_page")} disabled={currentPage <= 1 || editing !== null}
              onClick={() => setPage((value) => Math.max(1, value - 1))}>
              <Icon name="chevron_left" aria-hidden />
            </button>
            <span>{currentPage} / {pages}</span>
            <button type="button" aria-label={t("common.next_page")} disabled={currentPage >= pages || editing !== null}
              onClick={() => setPage((value) => Math.min(pages, value + 1))}>
              <Icon name="chevron_right" aria-hidden />
            </button>
          </span>
          <label>
            <select aria-label={t("translations.per_page")} value={pageSize} disabled={editing !== null}
              onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
              {PAGE_SIZES.map((size) => <option key={size} value={size}>{size} {t("translations.per_page")}</option>)}
            </select>
          </label>
        </div>
      </footer>
    </div>
  );
}
