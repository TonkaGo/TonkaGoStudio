// System settings tab of the Verwaltungsbereich (ReferenceCMS-style
// System Settings): collapsible sections for localization, debug,
// website (default site), document versions and navigation. Existing
// capabilities are reused, not duplicated: the language settings live
// here, the site edits go through the site API.
import { useEffect, useState, type ReactNode } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import {
  createLanguage,
  deleteLanguage,
  listLanguages,
  updateLanguage,
  type Language,
} from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { ActionFooter } from "../../ui/ActionFooter";
import { Icon } from "../../ui/Icon";

interface SettingEntry {
  key: string;
  label: string;
  kind: string;
  value: unknown;
  effective_source?: string;
}

interface SiteRow {
  id: number;
  name: string;
  is_effective_default: boolean;
  root_document_id: number | null;
  domains: string[];
  error_document_id: number | null;
  redirect_unknown_domains: boolean;
}

export function SettingsTab() {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [entries, setEntries] = useState<SettingEntry[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [site, setSite] = useState<SiteRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    void apiJson<SettingEntry[]>("/settings")
      .then(setEntries)
      .catch((err) => setError(messageOf(err)));
    void listLanguages()
      .then(setLanguages)
      .catch((err) => setError(messageOf(err)));
    void apiJson<SiteRow[]>("/documents/sites")
      .then((sites) => setSite(sites.find((candidate) => candidate.is_effective_default) ?? null))
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(() => {
    load();
  }, []);

  const patch = (key: string, value: unknown) => {
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, value } : entry)));
  };

  const saveSettings = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      for (const entry of entries) {
        await apiFetch(`/settings/${entry.key}`, {
          method: "PUT",
          body: JSON.stringify({ value: entry.value }),
        }, csrfToken ?? "");
      }
      setNotice("Einstellungen gespeichert.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const entry = (key: string): SettingEntry | undefined => entries.find((candidate) => candidate.key === key);
  const valueOf = (key: string): string => String(entry(key)?.value ?? "");
  const boolOf = (key: string): boolean => entry(key)?.value === true;
  const numberOrNull = (raw: string): number | null => {
    const parsed = Number(raw);
    return raw !== "" && Number.isFinite(parsed) ? parsed : null;
  };

  return (
    <div className="settings-tab">
      <h2>Systemeinstellungen</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok" role="status">{notice}</p>}

      <SettingsSection title="Lokalisierung & Internationalisierung" icon="translate">
        <LanguageManager
          languages={languages}
          csrfToken={csrfToken ?? ""}
          onError={setError}
          onChanged={() => void listLanguages().then(setLanguages)}
        />
      </SettingsSection>

      <SettingsSection title="Debug" icon="bug_report">
        <label className="settings-check">
          <input
            type="checkbox"
            checked={boolOf("translations.debug")}
            onChange={(event) => patch("translations.debug", event.target.checked)}
          />
          {entry("translations.debug")?.label ?? "Übersetzungen markieren"}
        </label>
        <p className="hint">Übersetzungstexte der Site zeigen ihren Schlüssel (Debug-Ausgabe).</p>
        <label>
          {entry("mail.debug_to")?.label ?? "Debug-E-Mail-Adressen"}
          {entry("mail.debug_to")?.effective_source && (
            <span className="settings-source">wirksam aus: {entry("mail.debug_to")!.effective_source === "env" ? "Umgebung (ENV)" : "Studio"}</span>
          )}
          <input
            value={valueOf("mail.debug_to")}
            placeholder="adresse@example.test, zweite@example.test"
            onChange={(event) => patch("mail.debug_to", event.target.value)}
          />
        </label>
        <p className="hint">Komma-getrennt; alle ausgehenden E-Mails inkl. BCC und Newsletter landen nur noch bei diesen Adressen. Eine gesetzte Umgebungsvariable hat stets Vorrang.</p>
      </SettingsSection>

      <SettingsSection title="Website – Standard-Site" icon="language">
        {site ? (
          <SiteEditor site={site} csrfToken={csrfToken ?? ""} onError={setError} onSaved={(updated) => setSite(updated)} />
        ) : (
          <p className="hint">Keine Standard-Site gefunden.</p>
        )}
      </SettingsSection>

      <SettingsSection title="Dokumente – Versionen" icon="history">
        <div className="settings-grid">
          {(["documents", "assets", "objects"] as const).map((kind) => (
            <div key={kind} className="settings-row">
              <span className="settings-kind">{{ documents: "Dokumente", assets: "Assets", objects: "Objekte" }[kind]}</span>
              <label>
                neueste behalten
                <input
                  type="number"
                  min={1}
                  value={valueOf(`versions.keep_steps_${kind}`)}
                  onChange={(event) => patch(`versions.keep_steps_${kind}`, numberOrNull(event.target.value) ?? "")}
                />
              </label>
              <label>
                Tage
                <input
                  type="number"
                  min={1}
                  value={valueOf(`versions.keep_days_${kind}`)}
                  onChange={(event) => patch(`versions.keep_days_${kind}`, numberOrNull(event.target.value) ?? "")}
                />
              </label>
            </div>
          ))}
        </div>
        <p className="hint">Ältere Versionen werden stündlich bereinigt; die neuesten Versionen, junge Versionen und die letzte veröffentlichte bleiben geschützt. Eine gesetzte Umgebungsvariable (TONKAGO_VERSIONS_*) hat Vorrang.</p>
      </SettingsSection>

      <SettingsSection title="Navigation" icon="format_list_numbered">
        <label>
          {entry("tree.page_size")?.label ?? "Einträge pro Baumseite"}
          <input
            type="number"
            min={10}
            max={100}
            value={valueOf("tree.page_size")}
            onChange={(event) => patch("tree.page_size", numberOrNull(event.target.value) ?? "")}
          />
        </label>
        <p className="hint">Seitenweise Laden der Bäume (10–100 Einträge).</p>
      </SettingsSection>

      <ActionFooter label="Systemeinstellungen" info={notice ?? ""}>
        <button type="button" disabled={busy} onClick={() => void saveSettings()}>
          Speichern
        </button>
      </ActionFooter>
    </div>
  );
}

// SettingsSection is one collapsible group of the settings page.
function SettingsSection({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return (
    <details className="settings-section" open>
      <summary>
        <Icon name={icon} /> {title}
      </summary>
      <div className="settings-section-body">{children}</div>
    </details>
  );
}

// LanguageManager edits the configured languages inline: fallback
// chains, mandatory flag, default flag, create and delete. Fallbacks
// are display-only (§5.2); cycles and unknown codes reject server-side.
function LanguageManager({
  languages,
  csrfToken,
  onError,
  onChanged,
}: {
  languages: Language[];
  csrfToken: string;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");

  const save = async (language: Language, patch: Partial<Language>) => {
    setBusyCode(language.code);
    onError("");
    try {
      await updateLanguage(csrfToken, language.code, {
        name: language.name,
        is_default: language.is_default,
        active: language.active,
        fallbacks: language.fallbacks,
        is_mandatory: language.is_mandatory,
        ...patch,
      });
      onChanged();
    } catch (err) {
      onError(messageOf(err));
    } finally {
      setBusyCode(null);
    }
  };

  const create = async () => {
    onError("");
    if (!newCode.trim() || !newName.trim()) {
      onError("Code und Name erforderlich.");
      return;
    }
    try {
      await createLanguage(csrfToken, {
        code: newCode.trim().toLowerCase(),
        name: newName.trim(),
        is_default: false,
        active: true,
        fallbacks: [],
        is_mandatory: false,
      });
      setNewCode("");
      setNewName("");
      onChanged();
    } catch (err) {
      onError(messageOf(err));
    }
  };

  const remove = async (language: Language) => {
    onError("");
    try {
      await deleteLanguage(csrfToken, language.code);
      onChanged();
    } catch (err) {
      onError(messageOf(err));
    }
  };

  const toggleFallback = (language: Language, code: string) => {
    const next = language.fallbacks.includes(code)
      ? language.fallbacks.filter((entry) => entry !== code)
      : [...language.fallbacks, code];
    void save(language, { fallbacks: next });
  };

  return (
    <div className="language-manager">
      <div className="language-manager-rows">
        {languages.map((language) => (
          <div key={language.code} className="language-row">
            <div className="language-row-head">
              <strong>{language.name}</strong> <span className="hint">({language.code})</span>
              {language.is_default && <span className="settings-badge">Standard</span>}
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={language.is_mandatory}
                  disabled={busyCode === language.code}
                  onChange={(event) => void save(language, { is_mandatory: event.target.checked })}
                />
                Pflichtsprache
              </label>
              <button
                type="button"
                className="language-remove"
                aria-label={`Sprache ${language.name} löschen`}
                disabled={language.is_default || busyCode === language.code}
                onClick={() => void remove(language)}
              >
                <Icon name="delete" />
              </button>
            </div>
            <div className="language-row-fallbacks">
              <span className="hint">Fallbacks:</span>
              {languages
                .filter((candidate) => candidate.code !== language.code)
                .map((candidate) => (
                  <label key={candidate.code} className="settings-check">
                    <input
                      type="checkbox"
                      checked={language.fallbacks.includes(candidate.code)}
                      disabled={busyCode === language.code}
                      onChange={() => toggleFallback(language, candidate.code)}
                    />
                    {candidate.code}
                  </label>
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="language-manager-add">
        <input
          placeholder="Code (z. B. fr)"
          value={newCode}
          onChange={(event) => setNewCode(event.target.value)}
        />
        <input
          placeholder="Name (z. B. Français)"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <button type="button" onClick={() => void create()}>
          <Icon name="add" /> Sprache hinzufügen
        </button>
      </div>
      <p className="hint">Fallbacks zeigen fehlende Werte aus Ersatzsprachen an, ohne gespeicherte Daten zu verändern. Pflichtsprachen verlangen, dass Pflichtfelder von Objekten in jeder Pflichtsprache ausgefüllt sind.</p>
    </div>
  );
}

// SiteEditor edits the default site (main domain, unknown-domain
// redirect, error pages) through the existing site API.
function SiteEditor({
  site,
  csrfToken,
  onError,
  onSaved,
}: {
  site: SiteRow;
  csrfToken: string;
  onError: (message: string) => void;
  onSaved: (site: SiteRow) => void;
}) {
  const [mainDomain, setMainDomain] = useState(site.domains[0] ?? "");
  const [redirectUnknown, setRedirectUnknown] = useState(site.redirect_unknown_domains);
  const [errorDoc, setErrorDoc] = useState<number | null>(site.error_document_id);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    onError("");
    try {
      const domains = mainDomain.trim() ? [mainDomain.trim(), ...site.domains.slice(1)] : site.domains.slice(1);
      const updated = await apiJson<Partial<SiteRow>>(`/sites/${site.id}`, {
        method: "PUT",
        body: JSON.stringify({
          root_document_id: site.root_document_id,
          domains,
          error_document_id: errorDoc,
          redirect_unknown_domains: redirectUnknown,
        }),
      }, csrfToken);
      onSaved({ ...site, ...updated, domains, error_document_id: errorDoc, redirect_unknown_domains: redirectUnknown });
    } catch (err) {
      onError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="site-editor">
      <label>
        Hauptdomain
        <input value={mainDomain} onChange={(event) => setMainDomain(event.target.value)} placeholder="www.example.test" />
      </label>
      <label className="settings-check">
        <input
          type="checkbox"
          checked={redirectUnknown}
          onChange={(event) => setRedirectUnknown(event.target.checked)}
        />
        Unbekannte Domains auf die Hauptdomain umleiten
      </label>
      <p className="hint">Bisher zeigen unbekannte Domains die Standardseite. Der Schalter leitet GET-Anfragen (302) zur Hauptdomain weiter; Standard ist das bisherige Verhalten.</p>
      <label>
        Standard-Fehlerseite (Dokument-ID)
        <input
          type="number"
          min={1}
          value={errorDoc ?? ""}
          onChange={(event) => setErrorDoc(event.target.value === "" ? null : Number(event.target.value))}
        />
      </label>
      <button type="button" disabled={busy} onClick={() => void save()}>
        Website speichern
      </button>
      <p className="hint">Die übrigen Sites behalten ihre eigenen Domains und Fehlerseiten. Die Fehlerseite lässt sich auch per Dokumentauswahl im Seitenbaum setzen.</p>
    </div>
  );
}
