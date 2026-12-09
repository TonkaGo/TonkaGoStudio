import { useEffect, useRef, useState } from "react";

import { apiFetch, apiUrl } from "../../../api/client";
import { listLanguages, type Language } from "../../../api/languages";
import { listTranslations, type TranslationRow } from "../../../api/translations";
import { useAuthStore } from "../../auth/authStore";
import { Icon } from "../../ui/Icon";
import { uiConfirm } from "../../ui/dialogs";
import { messageOf } from "../../shared/messages";

interface Draft {
  key: string;
  language: string;
  text: string;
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

export function TranslationsTab() {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [translations, setTranslations] = useState<TranslationRow[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [draft, setDraft] = useState<Draft>({ key: "", language: "", text: "" });
  const [editing, setEditing] = useState<Draft | null>(null);
  const [hiddenLanguages, setHiddenLanguages] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = async () => {
    setTranslations(await listTranslations());
  };

  useEffect(() => {
    void Promise.all([listTranslations(), listLanguages()])
      .then(([rows, availableLanguages]) => {
        setTranslations(rows);
        setLanguages(availableLanguages);
        const defaultLanguage = availableLanguages.find((language) => language.is_default)
          ?? availableLanguages[0];
        setDraft((current) => ({ ...current, language: defaultLanguage?.code ?? "" }));
      })
      .catch((err) => setError(messageOf(err)));
  }, []);

  const upsert = async (value: Draft, isNew: boolean) => {
    if (isNew && translations.some((row) => row.key === value.key.trim() && row.language === value.language)
      && !await uiConfirm(`Der Schlüssel „${value.key.trim()}“ ist in dieser Sprache bereits vorhanden. Text ersetzen?`, {
        title: "Übersetzung ersetzen",
        confirmLabel: "Ersetzen",
      })) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/translations", { method: "POST", body: JSON.stringify(value) }, csrfToken ?? "");
      setNotice("Übersetzung gespeichert.");
      if (isNew) {
        setDraft((current) => ({ ...current, key: "", text: "" }));
      } else {
        setEditing(null);
      }
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (key: string) => {
    if (!await uiConfirm(`„${key}“ und alle zugehörigen Sprachversionen löschen?`, {
      title: "Übersetzung löschen",
      confirmLabel: "Löschen",
      danger: true,
    })) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/translations/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken ?? "");
      setEditing(null);
      setNotice(`Übersetzung „${key}“ gelöscht.`);
      await load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const exportFile = async (format: "csv" | "xliff") => {
    setBusy(true);
    setError(null);
    try {
      const language = draft.language;
      const response = await fetch(
        apiUrl(`/translations/export?format=${format}${format === "xliff" ? `&language=${encodeURIComponent(language)}` : ""}`),
        { credentials: "include" },
      );
      if (!response.ok) {
        throw new Error(`Export fehlgeschlagen (${response.status})`);
      }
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
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(apiUrl("/translations/import"), {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken ?? "" },
        credentials: "include",
        body: form,
      });
      const body = (await response.json()) as { imported?: number; skipped?: number; error?: { message?: string } };
      if (!response.ok) {
        throw new Error(body.error?.message ?? "Import fehlgeschlagen");
      }
      setNotice(`Import: ${body.imported ?? 0} übernommen, ${body.skipped ?? 0} übersprungen.`);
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
        void upsert(draft, true);
      }}>
        <strong>Neue Übersetzung</strong>
        <input aria-label="Neuer Schlüssel" placeholder="Schlüssel" value={draft.key} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, key: event.target.value })} />
        <select aria-label="Sprache für neue Übersetzung" value={draft.language} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, language: event.target.value })}>
          <option value="" disabled>Sprache wählen</option>
          {languages.map((language) => <option key={language.code} value={language.code}>{language.name} ({language.code})</option>)}
        </select>
        <input aria-label="Neuer Übersetzungstext" placeholder="Text" value={draft.text} required disabled={editing !== null}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
        <button type="submit" disabled={busy || !draft.language || editing !== null}>+ Neu</button>
        <input type="search" aria-label="Übersetzungen suchen" placeholder="Schlüssel suchen" value={search} disabled={editing !== null}
          onChange={(event) => setSearch(event.target.value)} />
        <details className="translations-language-filter">
          <summary>Sprachen ein-/ausblenden</summary>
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
            <th>Schlüssel</th>
            {visibleLanguages.map((code) => <th key={code}>{languageName(code)} <span>({code})</span></th>)}
            <th>Aktionen</th>
          </tr></thead>
          <tbody>
            {keys.map((key) => <tr key={key}>
              <th scope="row">{key}</th>
              {visibleLanguages.map((code) => <td key={code}>
                {editing?.key === key && editing.language === code ? (
                  <form className="translations-cell-edit" onSubmit={(event) => {
                    event.preventDefault();
                    void upsert(editing, false);
                  }}>
                    <input aria-label={`${key} – ${languageName(code)}`} value={editing.text} required
                      onChange={(event) => setEditing({ ...editing, text: event.target.value })} autoFocus />
                    <button type="submit" disabled={busy}>Speichern</button>
                    <button type="button" disabled={busy} onClick={() => setEditing(null)}>Abbrechen</button>
                  </form>
                ) : (
                  <button type="button" className="translations-cell" disabled={busy || editing !== null}
                    aria-label={`${key} – ${languageName(code)} bearbeiten`}
                    onClick={() => setEditing({ key, language: code, text: grouped.get(key)?.get(code) ?? "" })}>
                    {grouped.get(key)?.get(code) || <span>Hinzufügen</span>}
                  </button>
                )}
              </td>)}
              <td><button type="button" className="translations-delete" disabled={busy || editing !== null}
                aria-label={`${key} löschen`} onClick={() => void remove(key)}><Icon name="delete" /></button></td>
            </tr>)}
            {keys.length === 0 && <tr><td colSpan={visibleLanguages.length + 2}>Keine Übersetzungen gefunden.</td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="translations-footer">
        <div className="translations-io">
          <button type="button" disabled={busy || editing !== null} onClick={() => void exportFile("csv")}>CSV-Export</button>
          <button type="button" disabled={busy || !draft.language || editing !== null} onClick={() => void exportFile("xliff")}>
            XLIFF-Export ({draft.language || "Sprache wählen"})
          </button>
          <label className="translations-import">
            <input ref={fileInput} type="file" accept=".csv,.xlf,.xliff,text/csv,application/x-xliff+xml"
              disabled={busy || editing !== null} onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
              }} />
            CSV / XLIFF importieren
          </label>
        </div>
        <span>{keys.length} Schlüssel</span>
      </footer>
    </div>
  );
}
