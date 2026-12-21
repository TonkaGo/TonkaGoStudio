import { STUDIO_LANGUAGES, loadStudioTranslations, useT } from "../../i18n";
import { StudioCheckbox, StudioInput, StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioPager } from "../../ui/StudioPager";
import { StudioSelect } from "../../ui/StudioSelect";
import { useEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "../../../api/client";
import { listLanguages, type Language } from "../../../api/languages";
import { listTranslationDomains, listTranslations, type TranslationRow } from "../../../api/translations";
import { useAuthStore } from "../../auth/authStore";
import { Icon } from "../../ui/Icon";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { useColumnProfile } from "../../ui/useColumnProfile";
import { DataGrid, type GridColumn } from "../../ui/DataGrid";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { FlagIcon, languageRegionCode } from "../../ui/FlagIcon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { uiConfirm, uiPrompt } from "../../ui/dialogs";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { useToastStore } from "../../ui/toastStore";

const PAGE_SIZES = [20, 50, 100, 250] as const;
// Option value of "＋ Neuer Bereich" (no valid domain name contains "+").
const NEW_DOMAIN = "+new";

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

/** Brick manifest texts live in the studio domain under brick.<key>.… */
export function isBrickTranslationKey(key: string): boolean {
  return key.startsWith("brick.");
}

export function matchesStudioScope(key: string, scope: string): boolean {
  if (scope === "bricks") return isBrickTranslationKey(key);
  if (scope === "ui") return !isBrickTranslationKey(key) && !key.startsWith("bundle.");
  return scope === "all" || key.startsWith(scope);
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

// One grid row: a translation key with its text per language.
interface KeyRow {
  key: string;
  texts: Map<string, string>;
  catalog: boolean;
  isNew: boolean;
}

/**
 * Übersetzungen (Verwaltungsbereich): editierbare Tabelle — eine Zeile
 * pro Schlüssel, eine Spalte pro Sprache. Jede Sprachzelle wird direkt
 * bearbeitet (Doppelklick / Enter / Tippen) und sofort gespeichert;
 * leere Zellen zeigen den mitgelieferten Katalogtext als Vorschlag.
 * Neue Schlüssel erscheinen als Zeile oben und entstehen mit dem
 * ersten gespeicherten Text.
 */
export function TranslationsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const userLanguage = useAuthStore((state) => state.user?.language);
  const [translations, setTranslations] = useState<TranslationRow[]>([]);
  const [domain, setDomain] = useState("messages");
  const [domains, setDomains] = useState<string[]>(["messages", "studio"]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [newKey, setNewKey] = useState("");
  const [newKeys, setNewKeys] = useState<string[]>([]);
  const [exportLanguage, setExportLanguage] = useState("");
  const [catalogs, setCatalogs] = useState<Map<string, Map<string, string>>>(new Map());
  const [search, setSearch] = useState("");
  // Studio domain only: brick manifest texts (keys brick.…) apart from
  // the studio UI texts.
  const [scope, setScope] = useState("all");
  const [busy, setBusy] = useState(false);
  const [loadedDomain, setLoadedDomain] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [focusRequest, setFocusRequest] = useState<{ rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setTranslations(await listTranslations(undefined, domain));
  };

  useEffect(() => {
    let active = true;
    setLoadedDomain(null);
    setTranslations([]);
    setNewKeys([]);
    setPage(1);
    void Promise.all([listTranslations(undefined, domain), domain === "studio" ? Promise.resolve([]) : listLanguages()])
      .then(([rows, availableLanguages]) => {
        if (!active) return;
        if (domain === "studio") {
          availableLanguages = studioLanguages(rows);
        }
        setTranslations(rows);
        setLoadedDomain(domain);
        setLanguages(availableLanguages);
        const defaultLanguage = availableLanguages.find((language) => language.is_default) ?? availableLanguages[0];
        setExportLanguage((current) => current || defaultLanguage?.code || "");
      })
      .catch((err) => { if (active) pushErrorToast(messageOf(err)); });
    return () => { active = false; };
  }, [domain]);

  useEffect(() => {
    void listTranslationDomains().then(setDomains).catch((err) => pushErrorToast(messageOf(err)));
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

  const grouped = useMemo(() => groupTranslations(translations), [translations]);
  const languageCodes = [...new Set([...languages.map((language) => language.code), ...translations.map((row) => row.language)])];
  const languageName = (code: string) => languages.find((language) => language.code === code)?.name ?? code;

  const bundleScopes = useMemo(() => [...new Set([...grouped.keys()]
    .map((key) => /^bundle\.([^.]+)\./.exec(key)?.[1])
    .filter((name): name is string => !!name))].sort(), [grouped]);

  const allRows = useMemo<KeyRow[]>(() => {
    const needle = search.toLocaleLowerCase();
    const stored = [...grouped.keys()]
      .filter((key) => !newKeys.includes(key))
      .filter((key) => domain !== "studio" || scope === "all" || matchesStudioScope(key, scope))
      .filter((key) => {
        if (!needle) return true;
        if (key.toLocaleLowerCase().includes(needle)) return true;
        return [...(grouped.get(key)?.values() ?? [])].some((text) => text.toLocaleLowerCase().includes(needle));
      })
      .sort()
      .map((key) => ({ key, texts: grouped.get(key) ?? new Map(), catalog: catalogs.has(key), isNew: false }));
    const pending = newKeys.filter((key) => domain !== "studio" || matchesStudioScope(key, scope)).map((key) => ({ key, texts: grouped.get(key) ?? new Map<string, string>(), catalog: false, isNew: true }));
    return [...pending, ...stored];
  }, [grouped, search, catalogs, newKeys, domain, scope]);

  const pages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const rows = allRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const saveCell = async (row: KeyRow, language: string, text: string) => {
    if (loadedDomain !== domain) throw new Error(t("translations.domain_loading"));
    await apiFetch("/translations", {
      method: "POST",
      body: JSON.stringify({ domain, key: row.key, language, text }),
    }, csrfToken ?? "");
    setTranslations((current) => {
      const index = current.findIndex((candidate) => candidate.key === row.key && candidate.language === language);
      if (index < 0) return [...current, { domain, key: row.key, language, text }];
      const next = [...current];
      next[index] = { ...next[index], text };
      return next;
    });
    if (row.isNew) setNewKeys((current) => current.filter((key) => key !== row.key));
  };

  // "+ Neu": the key lands as an editable row on top with the first
  // language cell in edit mode; it is stored with its first text.
  const createRow = (event?: React.FormEvent) => {
    event?.preventDefault();
    const prefix = domain === "studio" && scope.startsWith("bundle.") ? scope : "";
    const raw = newKey.trim();
    if (!raw) return;
    const key = raw.startsWith(prefix) ? raw : prefix + raw;
    if (!key) return;
    if (grouped.has(key) || newKeys.includes(key)) {
      pushErrorToast(t("translations.duplicate_key", { key }));
      return;
    }
    setNewKey("");
    setSearch("");
    setPage(1);
    setNewKeys((current) => [key, ...current]);
    if (visibleLanguages[0]) {
      setFocusRequest({ rowKey: key, columnKey: `lang:${visibleLanguages[0]}`, edit: true, nonce: Date.now() });
    }
  };

  const remove = async (row: KeyRow) => {
    if (row.isNew) {
      setNewKeys((current) => current.filter((key) => key !== row.key));
      return;
    }
    if (loadedDomain !== domain) return;
    if (row.catalog) {
      pushErrorToast(t("translations.delete_blocked"));
      return;
    }
    if (!await uiConfirm(t("translations.delete_all_confirm", { key: row.key }), {
      title: t("translations.delete_title"),
      confirmLabel: t("common.delete"),
      danger: true,
    })) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/translations?domain=${encodeURIComponent(domain)}&key=${encodeURIComponent(row.key)}`, { method: "DELETE" }, csrfToken ?? "");
      useToastStore.getState().push(t("translations.deleted", { key: row.key }), "success");
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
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
    try {
      const response = await apiFetch("/translations/catalogs?overwrite=true", { method: "POST" }, csrfToken ?? "");
      const body = (await response.json()) as { installed?: number };
      useToastStore.getState().push(t("translations.catalogs_reinstalled", { count: body.installed ?? 0 }), "success");
      await load();
      if (userLanguage) await loadStudioTranslations(userLanguage);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const exportFile = async (format: "csv" | "xliff") => {
    if (loadedDomain !== domain) return;
    setBusy(true);
    try {
      const response = await apiFetch(
        `/translations/export?domain=${encodeURIComponent(domain)}&format=${format}${format === "xliff" ? `&language=${encodeURIComponent(exportLanguage)}` : ""}`,
      );
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = match?.[1] ?? `tonkago-translations.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
      useToastStore.getState().push(t("translations.exported"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const importFile = async (file: File) => {
    if (loadedDomain !== domain) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await apiFetch(`/translations/import?domain=${encodeURIComponent(domain)}`, {
        method: "POST",
        body: form,
      }, csrfToken ?? undefined);
      const body = (await response.json()) as { imported?: number; skipped?: number };
      useToastStore.getState().push(t("translations.import_result", { imported: body.imported ?? 0, skipped: body.skipped ?? 0 }), "success");
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
      if (fileInput.current) {
        fileInput.current.value = "";
      }
    }
  };

  // "＋ Neuer Bereich" in the domain select: asks for a bundle domain
  // (e.g. "shop" or "shop.checkout") and switches to it.
  const addDomain = async () => {
    const value = (await uiPrompt(t("translations.domain_bundle"), "", {
      title: t("translations.domain_new"),
      confirmLabel: t("translations.choose_domain"),
    }))?.trim();
    if (!value) return;
    if (!/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(value)) {
      pushErrorToast(t("translations.domain_invalid"));
      return;
    }
    setDomains((current) => current.includes(value) ? current : [...current, value]);
    setDomain(value);
  };

  // Cleanup drops keys that were added but never got a text.
  const cleanup = () => {
    if (newKeys.length > 0) {
      setNewKeys([]);
      return;
    }
    useToastStore.getState().push(t("translations.cleanup_hint"), "success");
  };

  const columns: GridColumn<KeyRow>[] = [
    {
      key: "key",
      header: t("translations.key"),
      required: true,
      width: 280,
      mono: true,
      value: (row) => row.key,
      render: (row) => (
        <>
          {row.key}
          {row.catalog && <span className="translations-catalog-badge">{t("translations.catalog_badge")}</span>}
          {row.isNew && <span className="translations-new-badge">{t("translations.new_row_hint")}</span>}
        </>
      ),
    },
    ...languageCodes.map<GridColumn<KeyRow>>((code) => ({
      key: `lang:${code}`,
      label: `${languageName(code)} (${code})`,
      header: (
        <span className="translations-lang-head">
          <FlagIcon code={languageRegionCode(code)} size={14} /> {languageName(code)} <span>({code})</span>
        </span>
      ),
      width: 260,
      type: "textarea",
      editable: true,
      value: (row) => row.texts.get(code) ?? "",
      sortValue: (row) => row.texts.get(code) ?? "",
      render: (row, value) => {
        if (value) return String(value);
        const backup = row.catalog ? catalogs.get(row.key)?.get(code) ?? "" : "";
        if (backup) return <span className="translations-cell-backup" title={t("translations.catalog_backup")}>{backup}</span>;
        return <span className="data-grid-placeholder">{t("common.add")}</span>;
      },
    })),
  ];

  const profile = useColumnProfile(domain === "studio" ? "translations.studio" : "translations.content", columns);
  const visibleLanguages = profile.columns.filter((column) => column.key.startsWith("lang:")).map((column) => column.key.slice(5));

  return (
    <AdminWorkspace
      flushBody
      meta={t("translations.entries_total", { count: allRows.length })}
      footerLabel={t("translations.title")}
      actions={
        <>
          <span className="page-head-field" title={t("translations.domain")}>
            <Icon name="folder" aria-hidden />
            <StudioSelect ariaLabel={t("translations.domain_select")} value={domain}
              disabled={busy}
              onChange={(selectedValue) => {
                if (selectedValue === NEW_DOMAIN) void addDomain();
                else setDomain(selectedValue);
              }}
              options={[
                ...domains.map((item) => ({ value: item, label: item })),
                { value: NEW_DOMAIN, label: "＋ " + t("translations.domain_add") },
              ]}
            />
          </span>
          {domain === "studio" && (
            <span className="page-head-field" title={t("translations.scope")}>
              <Icon name="filter_list" aria-hidden />
              <StudioSelect ariaLabel={t("translations.scope")} value={scope}
                onChange={(selectedValue) => { setScope(selectedValue); setPage(1); }}
                options={[
                  { value: "all", label: t("translations.scope_all") },
                  { value: "ui", label: t("translations.scope_ui") },
                  { value: "bricks", label: t("translations.scope_bricks") },
                  ...bundleScopes.map(name => ({ value: `bundle.${name}.`, label: `Bundle · ${name}` })),
                ]}
              />
            </span>
          )}
          {profile.control}
          <details className="translations-language-filter" title={t("translations.toggle_languages")}>
            <summary>
              <Icon name="translate" aria-hidden /> {t("languages.title")}
              <span className="studio-pill">{visibleLanguages.length}/{languageCodes.length}</span>
              <Icon name="expand_more" aria-hidden />
            </summary>
            <div>
              {languageCodes.map((code) => (
                <label key={code}>
                  <StudioCheckbox checked={visibleLanguages.includes(code)} disabled={profile.busy} onChange={(event) => {
                    const key = `lang:${code}`;
                    const keys = profile.columns.map((column) => column.key);
                    void profile.save(event.target.checked ? [...keys, key] : keys.filter((item) => item !== key));
                  }} />
                  <FlagIcon code={languageRegionCode(code)} size={16} /> {languageName(code)} ({code})
                </label>
              ))}
            </div>
          </details>
          <span className="page-head-sep" aria-hidden="true" />
          <form className="translations-new" onSubmit={createRow}>
          <StudioInput
            aria-label={t("translations.new_key_aria")}
            placeholder={t("translations.key")}
            value={newKey}
            onChange={(event) => setNewKey(event.target.value)}
          />
          <button type="submit" className="primary" disabled={busy || loadedDomain !== domain || !newKey.trim()}>
            <Icon name="add" aria-hidden /> {t("translations.add_button")}
          </button>
          </form>
        </>
      }
      search={
        <StudioSearchInput
          aria-label={t("translations.search_aria")}
          placeholder={t("translations.search_key")}
          value={search}
          clearLabel={t("translations.search_aria")}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
        />
      }
      footerInfo={
        <div className="translations-io">
          <FooterMoreMenu
            label={t("translations.more_actions")}
            disabled={busy}
            items={[
              {
                label: t("translations.cleanup"),
                icon: "delete",
                disabled: busy || loadedDomain !== domain,
                onClick: cleanup,
              },
              {
                label: t("translations.export_csv"),
                icon: "download",
                disabled: busy || loadedDomain !== domain,
                onClick: () => void exportFile("csv"),
              },
              {
                label: t("translations.import_csv_xliff"),
                icon: "upload",
                disabled: busy || loadedDomain !== domain,
                onClick: () => fileInput.current?.click(),
              },
              {
                label: t("translations.export_xliff", { language: exportLanguage || t("translations.pick_language") }),
                icon: "download",
                disabled: busy || loadedDomain !== domain || !exportLanguage,
                onClick: () => void exportFile("xliff"),
              },
              {
                label: t("translations.catalogs_update"),
                icon: "refresh",
                disabled: busy,
                onClick: () => void reinstallCatalogs(),
              },
            ]}
          />
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.xlf,.xliff,text/csv,application/x-xliff+xml"
            disabled={busy || loadedDomain !== domain}
            style={{ display: "none" }}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
          <LanguagePicker
            ariaLabel={t("translations.language_aria")}
            value={exportLanguage}
            onChange={setExportLanguage}
            languages={languages}
            presets={[]}
            filterable={false}
            placeholder={t("translations.pick_language")}
          />
          <span className="data-grid-status">{t("grid.edit_hint")}</span>
        </div>
      }
      footerActions={
        <div className="translations-pager">
          <StudioPager
            flush
            page={currentPage}
            pages={pages}
            onPage={setPage}
            text={`${currentPage} / ${pages}`}
          />
          <StudioSelect
            ariaLabel={t("translations.per_page")}
            value={String(pageSize)}
            options={PAGE_SIZES.map((size) => ({ value: String(size), label: `${size} ${t("translations.per_page")}` }))}
            onChange={(value) => { setPageSize(Number(value)); setPage(1); }}
          />
        </div>
      }
    >
      <DataGrid
        ariaLabel={t("translations.title")}
        rows={rows}
        columns={profile.columns}
        rowKey={(row) => row.key}
        storageKey={`translations-${domain}`}
        loading={loadedDomain !== domain}
        focusRequest={focusRequest}
        rowClassName={(row) => (row.isNew ? "is-draft" : undefined)}
        onCellCommit={async (row, key, value) => {
          if (!key.startsWith("lang:")) return;
          await saveCell(row, key.slice(5), String(value ?? ""));
        }}
        empty={
          <div className="studio-empty">
            <Icon name="translate" aria-hidden />
            <strong>{t("translations.none_found")}</strong>
          </div>
        }
        rowActions={(row) => (
          <button
            type="button"
            className="icon-button danger"
            disabled={busy || row.catalog}
            title={row.catalog ? t("translations.delete_blocked") : t("common.delete")}
            aria-label={t("translations.delete_cell", { key: row.key })}
            onClick={() => void remove(row)}
          >
            <Icon name="delete" aria-hidden />
          </button>
        )}
      />
    </AdminWorkspace>
  );
}
