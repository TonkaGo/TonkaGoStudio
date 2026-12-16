// System settings tab of the Verwaltungsbereich (editor-style
// System Settings): collapsible sections for localization, debug,
// website (default site), document versions and navigation. Existing
// capabilities are reused, not duplicated: the language settings live
// here, the site edits go through the site API.
import { useI18nStore, useT } from "../../i18n";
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
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { LANGUAGE_PRESETS, LanguagePicker, languageFlagCode } from "../../ui/LanguagePicker";
import { FlagIcon } from "../../ui/FlagIcon";
import { languageName } from "../../ui/languageCodes";
import { pushErrorToast } from "../../ui/toastStore";
import { useToastStore } from "../../ui/toastStore";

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
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [entries, setEntries] = useState<SettingEntry[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [site, setSite] = useState<SiteRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    void apiJson<SettingEntry[]>("/settings")
      .then(setEntries)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listLanguages()
      .then(setLanguages)
      .catch((err) => pushErrorToast(messageOf(err)));
    void apiJson<SiteRow[]>("/documents/sites")
      .then((sites) => setSite(sites.find((candidate) => candidate.is_effective_default) ?? null))
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(() => {
    load();
  }, []);

  const patch = (key: string, value: unknown) => {
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, value } : entry)));
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      for (const entry of entries) {
        await apiFetch(`/settings/${entry.key}`, {
          method: "PUT",
          body: JSON.stringify({ value: entry.value }),
        }, csrfToken ?? "");
        if (entry.key === "documents.autosave_enabled") {
          window.dispatchEvent(new Event("tonkago:settings-changed"));
        }
      }
      useToastStore.getState().push(t("settings.saved"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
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
    <AdminWorkspace flushBody>
    <div className="settings-tab">
      <h2>{t("settings.title")}</h2>

      <SettingsSection title={t("settings.section_localization")} icon="translate">
        <LanguageManager
          languages={languages}
          csrfToken={csrfToken ?? ""}
          onError={(message) => pushErrorToast(message)}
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
          {entry("translations.debug")?.label ?? t("settings.debug_translations")}
        </label>
        <p className="hint">{t("settings.debug_translations_hint")}</p>
        <label>
          {entry("mail.debug_to")?.label ?? t("settings.debug_mail")}
          {entry("mail.debug_to")?.effective_source && (
            <span className="settings-source">{t("settings.effective_source")} {entry("mail.debug_to")!.effective_source === "env" ? t("settings.source_env") : "Studio"}</span>
          )}
          <input
            value={valueOf("mail.debug_to")}
            placeholder="adresse@example.test, zweite@example.test"
            onChange={(event) => patch("mail.debug_to", event.target.value)}
          />
        </label>
        <p className="hint">{t("settings.debug_mail_hint")}</p>
      </SettingsSection>

      <SettingsSection title={t("settings.section_website")} icon="language">
        {site ? (
          <SiteEditor site={site} csrfToken={csrfToken ?? ""} onError={(message) => pushErrorToast(message)} onSaved={(updated) => setSite(updated)} />
        ) : (
          <p className="hint">{t("settings.no_default_site")}</p>
        )}
      </SettingsSection>

      <SettingsSection title={t("settings.section_versions")} icon="history">
        <label className="settings-check">
          <input type="checkbox" checked={boolOf("documents.autosave_enabled")}
            onChange={(event) => patch("documents.autosave_enabled", event.target.checked)} />
          {entry("documents.autosave_enabled")?.label ?? t("settings.autosave")}
        </label>
        <p className="hint">{t("settings.autosave_hint")}</p>
        <div className="settings-grid">
          {(["documents", "assets", "objects"] as const).map((kind) => (
            <div key={kind} className="settings-row">
              <span className="settings-kind">{{ documents: t("settings.kind_documents"), assets: "Assets", objects: t("settings.kind_objects") }[kind]}</span>
              <label>
                {t("settings.keep_recent")}
                <input
                  type="number"
                  min={1}
                  value={valueOf(`versions.keep_steps_${kind}`)}
                  onChange={(event) => patch(`versions.keep_steps_${kind}`, numberOrNull(event.target.value) ?? "")}
                />
              </label>
              <label>
                {t("settings.days")}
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
        <p className="hint">{t("settings.versions_retention_hint")}</p>
      </SettingsSection>

      <SettingsSection title={t("settings.section_recyclebin")} icon="delete_sweep">
        <label className="settings-check">
          <input type="checkbox" checked={boolOf("recyclebin.cleanup_enabled")}
            onChange={(event) => patch("recyclebin.cleanup_enabled", event.target.checked)} />
          {entry("recyclebin.cleanup_enabled")?.label ?? t("settings.recyclebin_cleanup_enabled")}
        </label>
        <label>
          {entry("recyclebin.keep_days")?.label ?? t("settings.recyclebin_keep_days")}
          <input type="number" min={0} max={3650} value={valueOf("recyclebin.keep_days")}
            onChange={(event) => patch("recyclebin.keep_days", numberOrNull(event.target.value) ?? "")} />
        </label>
        <p className="hint">{t("settings.recyclebin_hint")}</p>
      </SettingsSection>

      <SettingsSection title={t("documents.navigation")} icon="format_list_numbered">
        <label>
          {entry("tree.page_size")?.label ?? t("settings.tree_page_size")}
          <input
            type="number"
            min={10}
            max={100}
            value={valueOf("tree.page_size")}
            onChange={(event) => patch("tree.page_size", numberOrNull(event.target.value) ?? "")}
          />
        </label>
        <p className="hint">{t("settings.tree_page_size_hint")}</p>
      </SettingsSection>

      <ActionFooter label={t("settings.title")} info={""}>
        <button type="button" disabled={busy} onClick={() => void saveSettings()}>
          {t("common.save")}
        </button>
      </ActionFooter>
    </div>
    </AdminWorkspace>
  );
}

interface ScheduleRow {
  name: string;
  bundle?: string;
  schedule: string;
  running: boolean;
  runs: number;
  skipped: number;
  next_run: string;
  last?: { started_at: string; finished_at: string; duration_ms: number; error?: string; skipped?: boolean };
}

interface LogRow {
  time: string;
  job: string;
  bundle?: string;
  level: string;
  message: string;
}

// CronJobsTab is the standalone cron jobs page (Administration nav,
// group Wartung; the same section also lives in the system settings).
export function CronJobsTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  return (
    <AdminWorkspace title={t("settings.section_cronjobs")}>
      <CronJobsSection csrfToken={csrfToken ?? ""} onError={(message) => pushErrorToast(message)} onNotice={(message) => useToastStore.getState().push(message, "success")} />
    </AdminWorkspace>
  );
}

// CronJobsSection lists the registered cron jobs (core dispatchers,
// bundles, project) with last-run state and a manual trigger.
export function CronJobsSection({
  csrfToken,
  onError,
  onNotice,
}: {
  csrfToken: string;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const t = useT();
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [busyName, setBusyName] = useState("");
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [live, setLive] = useState(true);
  const loadLogs = () => {
    void apiJson<LogRow[]>("/jobs/schedules/logs?limit=100")
      .then(setLogs)
      .catch(() => undefined);
  };
  useEffect(() => {
    if (!live) return;
    loadLogs();
    const timer = setInterval(loadLogs, 3000);
    return () => clearInterval(timer);
  }, [live]);
  const load = () => {
    void apiJson<ScheduleRow[]>("/jobs/schedules")
      .then(setRows)
      .catch((err) => onError(messageOf(err)));
  };
  useEffect(load, []);
  const runNow = async (name: string) => {
    setBusyName(name);
    try {
      await apiFetch(`/jobs/schedules/${encodeURIComponent(name)}/run`, { method: "POST" }, csrfToken);
      onNotice(t("settings.cronjob_started"));
      load();
    } catch (err) {
      onError(messageOf(err));
    } finally {
      setBusyName("");
    }
  };
  if (!rows.length) {
    return <p className="hint">{t("settings.cronjobs_empty")}</p>;
  }
  return (
    <>
      <table className="grid-table">
        <thead>
          <tr>
            <th>{t("settings.cronjobs_name")}</th>
            <th>{t("settings.cronjobs_bundle")}</th>
            <th>{t("settings.cronjobs_schedule")}</th>
            <th>{t("settings.cronjobs_next_run")}</th>
            <th>{t("settings.cronjobs_last_run")}</th>
            <th>{t("settings.cronjobs_runs")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{row.bundle || "core"}</td>
              <td>{row.schedule}</td>
              <td>{row.next_run ? new Date(row.next_run).toLocaleString() : "—"}</td>
              <td>
                {row.last
                  ? row.last.error
                    ? <span className="cron-error">{row.last.error}</span>
                    : `${row.last.duration_ms} ms`
                  : "—"}
                {row.running ? ` (${t("settings.cronjobs_running")})` : ""}
              </td>
              <td>{row.runs}{row.skipped > 0 ? ` (+${row.skipped})` : ""}</td>
              <td>
                <button type="button" disabled={busyName === row.name || row.running} onClick={() => void runNow(row.name)}>
                  {t("settings.cronjobs_run_now")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={load}>{t("settings.cronjobs_refresh")}</button>
      <h3>{t("settings.cronjobs_logs")}</h3>
      <button type="button" onClick={() => setLive((value) => !value)}>
        {live ? t("settings.cronjobs_pause") : t("settings.cronjobs_resume")}
      </button>
      {logs.length === 0 ? (
        <p className="hint">{t("settings.cronjobs_logs_empty")}</p>
      ) : (
        <div className="cron-log-console">
          {logs.map((entry, index) => (
            <div key={index} className={`cron-log-row cron-log-${entry.level}`}>
              <span className="cron-log-time">{new Date(entry.time).toLocaleTimeString()}</span>
              <span className="cron-log-job">{entry.job}</span>
              <span className="cron-log-message">{entry.message}</span>
            </div>
          ))}
        </div>
      )}
    </>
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
  const t = useT();
  const locale = useI18nStore((state) => state.language) || "en";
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

  const saveFallbacks = (language: Language, serialized: string) => {
    let next: string[] = [];
    try {
      const parsed: unknown = JSON.parse(serialized);
      if (Array.isArray(parsed)) {
        next = parsed.filter((entry): entry is string => typeof entry === "string");
      }
    } catch {
      next = [];
    }
    void save(language, { fallbacks: next });
  };

  return (
    <div className="language-manager">
      <div className="language-manager-rows">
        {languages.map((language) => (
          <div key={language.code} className="language-row">
            <div className="language-row-head">
              <FlagIcon code={languageFlagCode(language.code)} />
              <strong>{language.name}</strong> <span className="hint">({language.code})</span>
              {language.is_default && <span className="settings-badge">{t("settings.default_badge")}</span>}
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={language.is_mandatory}
                  disabled={busyCode === language.code}
                  onChange={(event) => void save(language, { is_mandatory: event.target.checked })}
                />
                {t("settings.mandatory_language")}
              </label>
              <button
                type="button"
                className="language-remove"
                aria-label={t("settings.language_delete", { name: language.name })}
                disabled={language.is_default || busyCode === language.code}
                onClick={() => void remove(language)}
              >
                <Icon name="delete" />
              </button>
            </div>
            <div className="language-row-fallbacks">
              <span className="hint">{t("settings.fallbacks_label")}</span>
              <LanguagePicker
                multiple
                presets={[]}
                languages={languages.filter(
                  (candidate) => candidate.code !== language.code && (candidate.active || language.fallbacks.includes(candidate.code)),
                )}
                value={JSON.stringify(language.fallbacks)}
                disabled={busyCode === language.code}
                ariaLabel={t("settings.fallbacks_label")}
                onChange={(serialized) => saveFallbacks(language, serialized)}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="language-manager-add">
        <LanguagePicker
          allLanguages
          value={newCode}
          placeholder={t("settings.language_code_hint")}
          ariaLabel={t("settings.language_code_hint")}
          onChange={(code) => {
            setNewCode(code);
            const preset = LANGUAGE_PRESETS.find((candidate) => candidate.code === code);
            setNewName(preset ? preset.label : languageName(code, locale));
          }}
        />
        <input
          placeholder={t("settings.language_name_hint")}
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <button type="button" onClick={() => void create()}>
          <Icon name="add" /> {t("settings.language_add")}
        </button>
      </div>
      <p className="hint">{t("settings.fallbacks_hint")}</p>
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
  const t = useT();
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
        {t("settings.main_domain")}
        <input value={mainDomain} onChange={(event) => setMainDomain(event.target.value)} placeholder="www.example.test" />
      </label>
      <label className="settings-check">
        <input
          type="checkbox"
          checked={redirectUnknown}
          onChange={(event) => setRedirectUnknown(event.target.checked)}
        />
        {t("settings.redirect_unknown_domains")}
      </label>
      <p className="hint">{t("settings.redirect_hint")}</p>
      <label>
        {t("settings.default_errordoc")}
        <input
          type="number"
          min={1}
          value={errorDoc ?? ""}
          onChange={(event) => setErrorDoc(event.target.value === "" ? null : Number(event.target.value))}
        />
      </label>
      <button type="button" disabled={busy} onClick={() => void save()}>
        {t("settings.save_website")}
      </button>
      <p className="hint">{t("settings.sites_hint")}</p>
    </div>
  );
}
