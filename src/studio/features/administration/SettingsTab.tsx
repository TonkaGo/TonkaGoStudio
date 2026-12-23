import { SystemHealth } from "./SystemHealth";
import { MaintenanceCard } from "./MaintenanceCard";
import { changedRows, saveMaintenance, useMaintenanceStore, type MaintenanceRow } from "./maintenanceStore";
// System settings tab of the Verwaltungsbereich (editor-style
// System Settings): collapsible sections for localization, debug,
// website (default site), document versions and navigation. Existing
// capabilities are reused, not duplicated: the language settings live
// here, the site edits go through the site API.
import { StudioButton } from "../../ui/StudioButton";
import { useI18nStore, useT } from "../../i18n";
import { useEffect, useState } from "react";

import { formatSize } from "../assets/assetDisplay";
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
import { Icon } from "../../ui/Icon";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { MailProfileSelect } from "../../ui/MailProfileSelect";
import { StudioInput, StudioSwitch } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { availableStyles } from "../../ui/studioStyles";
import { reloadStudioStyles, useStudioThemeStore } from "../../ui/useStudioTheme";
import { useTabsStore } from "../../workspace/tabsStore";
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
  mail_from?: string;
  mail_profile?: string;
  mail_profiles?: string[];
  effective_mail_from?: string;
}

const storageKeys = ["files", "images", "video", "uploads", "temporary", "expired", "review"] as const;
type StorageReport = Record<(typeof storageKeys)[number], number>;

function StorageUsage() {
  const t = useT();
  const [report, setReport] = useState<StorageReport | null>(null);
  const [busy, setBusy] = useState(false);
  const measure = async () => {
    setBusy(true);
    setReport(null);
    try {
      setReport(await apiJson<StorageReport>("/settings/storage"));
    } catch (error) {
      pushErrorToast(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void measure()}>{t("storage.measure")}</button>
      {report && storageKeys.map((key) => (
        <div className="studio-setting" key={key}>
          <span>{t(`storage.${key}`)}</span>
          <strong>{formatSize(report[key])}</strong>
        </div>
      ))}
    </>
  );
}

export function SettingsTab() {
  const isAdmin = useAuthStore((state) => Boolean(state.user?.is_admin));
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [tabKey] = useState(() => useTabsStore.getState().activeKey);
  const [entries, setEntries] = useState<SettingEntry[]>([]);
  const [savedEntries, setSavedEntries] = useState<SettingEntry[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [site, setSite] = useState<SiteRow | null>(null);
  const [siteDraft, setSiteDraft] = useState<SiteDraft | null>(null);
  const [locks, setLocks] = useState<MaintenanceRow[]>([]);
  const [savedLocks, setSavedLocks] = useState<MaintenanceRow[]>([]);
  const [busy, setBusy] = useState(false);

  const loadLocks = async () => {
    await useMaintenanceStore.getState().load();
    const { rows } = useMaintenanceStore.getState();
    setLocks(rows);
    setSavedLocks(rows);
  };

  const load = () => {
    void loadLocks().catch((err) => pushErrorToast(messageOf(err)));
    void apiJson<SettingEntry[]>("/settings")
      .then((rows) => { setEntries(rows); setSavedEntries(rows); })
      .catch((err) => pushErrorToast(messageOf(err)));
    void listLanguages()
      .then(setLanguages)
      .catch((err) => pushErrorToast(messageOf(err)));
    void apiJson<SiteRow[]>("/documents/sites")
      .then((sites) => {
        const effective = sites.find((candidate) => candidate.is_effective_default) ?? null;
        setSite(effective);
        setSiteDraft(effective ? siteDraftOf(effective) : null);
      })
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(() => {
    load();
  }, []);

  const changedEntries = entries.filter((entry) => {
    const saved = savedEntries.find((candidate) => candidate.key === entry.key);
    return JSON.stringify(saved?.value) !== JSON.stringify(entry.value);
  });
  const siteDirty = !!site && !!siteDraft && JSON.stringify(siteDraftOf(site)) !== JSON.stringify(siteDraft);
  const changedLocks = changedRows(savedLocks, locks);
  const dirty = changedEntries.length > 0 || siteDirty || changedLocks.length > 0;

  useEffect(() => {
    if (tabKey) useTabsStore.getState().setDirty(tabKey, dirty);
  }, [dirty, tabKey]);

  const patch = (key: string, value: unknown) => {
    setEntries((current) => current.map((entry) => (entry.key === key ? { ...entry, value } : entry)));
  };

  const saveSettings = async () => {
    if (!dirty || busy) return;
    setBusy(true);
    try {
      for (const entry of changedEntries) {
        await apiFetch(`/settings/${entry.key}`, {
          method: "PUT",
          body: JSON.stringify({ value: entry.value }),
        }, csrfToken ?? "");
        if (entry.key === "documents.autosave_enabled") {
          window.dispatchEvent(new Event("tonkago:settings-changed"));
        }
        if (entry.key === "studio.style") void reloadStudioStyles();
      }
      setSavedEntries(entries);
      if (siteDirty && site && siteDraft) {
        const domains = siteDraft.mainDomain.trim()
          ? [siteDraft.mainDomain.trim(), ...site.domains.slice(1)]
          : site.domains.slice(1);
        const updated = await apiJson<Partial<SiteRow>>(`/sites/${site.id}`, {
          method: "PUT",
          body: JSON.stringify({
            root_document_id: site.root_document_id,
            domains,
            error_document_id: siteDraft.errorDocumentId,
            redirect_unknown_domains: siteDraft.redirectUnknown,
            mail_from: siteDraft.mailFrom.trim(),
            mail_profile: siteDraft.mailProfile !== (site.mail_profile ?? "") ? siteDraft.mailProfile : undefined,
          }),
        }, csrfToken ?? "");
        const next = { ...site, ...updated, domains, error_document_id: siteDraft.errorDocumentId, redirect_unknown_domains: siteDraft.redirectUnknown, mail_from: siteDraft.mailFrom.trim() };
        setSite(next);
        setSiteDraft(siteDraftOf(next));
      }
      if (changedLocks.length) {
        for (const row of changedLocks) await saveMaintenance(row, csrfToken ?? "");
        await loadLocks();
      }
      useToastStore.getState().push(t("settings.saved"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    setEntries(savedEntries);
    setLocks(savedLocks);
    if (site) setSiteDraft(siteDraftOf(site));
  };

  // Ctrl+S saves, like every editor of the studio.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveSettings();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const entry = (key: string): SettingEntry | undefined => entries.find((candidate) => candidate.key === key);
  const valueOf = (key: string): string => String(entry(key)?.value ?? "");
  const boolOf = (key: string): boolean => entry(key)?.value === true;
  const numberOrNull = (raw: string): number | null => {
    const parsed = Number(raw);
    return raw !== "" && Number.isFinite(parsed) ? parsed : null;
  };
  const switchRow = (key: string, label: string, hint: string) => (
    <div className="studio-setting">
      <div>
        <strong>{label}</strong>
        <p className="hint">{hint}</p>
      </div>
      <StudioSwitch checked={boolOf(key)} ariaLabel={label} onChange={(next) => patch(key, next)} />
    </div>
  );
  const numberField = (key: string, label: string, min: number, max?: number) => (
    <label className="studio-field">
      <span className="studio-field-label">{entry(key)?.label ?? label}</span>
      <StudioInput type="number" min={min} max={max} value={valueOf(key)}
        onChange={(event) => patch(key, numberOrNull(event.target.value))} />
    </label>
  );
  const styles = useStudioThemeStore((state) => state.config);
  const styleFixed = entry("studio.style")?.effective_source === "env";
  const mailSource = entry("mail.debug_to")?.effective_source;

  return (
    <AdminWorkspace
      footerLabel={t("settings.title")}
      footerInfo={dirty ? <span className="studio-pill is-primary">{t("common.unsaved")}</span> : <span />}
      footerActions={
        <>
          <button type="button" disabled={busy || !dirty} onClick={discard}>{t("common.discard")}</button>
          <StudioButton busy={busy} busyLabel={t("common.save_busy")} icon="save" variant="primary" disabled={!dirty} onClick={() => void saveSettings()}>
            {t("common.save")}
          </StudioButton>
        </>
      }
    >
      <div className="studio-page">
        <div className="studio-cards">
          {isAdmin && <SystemHealth />}
          <section className="studio-card is-wide">
            <header>
              <Icon name="translate" aria-hidden />
              <h4>{t("settings.section_localization")}</h4>
              <span className="studio-card-note">{t("profile.applies_immediately")}</span>
            </header>
            <LanguageManager
              languages={languages}
              csrfToken={csrfToken ?? ""}
              onError={(message) => { if (message) pushErrorToast(message); }}
              onChanged={() => void listLanguages().then(setLanguages)}
            />
          </section>

          <section className="studio-card">
            <header><Icon name="language" aria-hidden /><h4>{t("settings.section_website")}</h4></header>
            {site && siteDraft ? (
              <>
                <label className="studio-field">
                  <span className="studio-field-label">{t("settings.main_domain")}</span>
                  <StudioInput value={siteDraft.mainDomain} placeholder="www.example.test"
                    onChange={(event) => setSiteDraft({ ...siteDraft, mainDomain: event.target.value })} />
                </label>
                <div className="studio-setting">
                  <div>
                    <strong>{t("settings.redirect_unknown_domains")}</strong>
                    <p className="hint">{t("settings.redirect_hint")}</p>
                  </div>
                  <StudioSwitch checked={siteDraft.redirectUnknown} ariaLabel={t("settings.redirect_unknown_domains")}
                    onChange={(next) => setSiteDraft({ ...siteDraft, redirectUnknown: next })} />
                </div>
                <label className="studio-field">
                  <span className="studio-field-label">{t("settings.default_errordoc")}</span>
                  <StudioInput type="number" min={1} value={siteDraft.errorDocumentId ?? ""}
                    onChange={(event) => setSiteDraft({ ...siteDraft, errorDocumentId: event.target.value === "" ? null : Number(event.target.value) })} />
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">{t("settings.mail_from")}</span>
                  <StudioInput value={siteDraft.mailFrom} placeholder={site.effective_mail_from || "info@example.test"}
                    onChange={(event) => setSiteDraft({ ...siteDraft, mailFrom: event.target.value })} />
                </label>
                <p className="hint">{t("settings.mail_from_hint")}</p>
        <MailProfileSelect names={site?.mail_profiles} value={siteDraft.mailProfile} onChange={(value) => setSiteDraft({ ...siteDraft, mailProfile: value })} label={t("settings.smtp_profile")} inherit={t("settings.smtp_inherit")} />
                <p className="hint">{t("settings.sites_hint")}</p>
              </>
            ) : (
              <p className="hint">{t("settings.no_default_site")}</p>
            )}
          </section>

          {locks.length > 0 && (
            <MaintenanceCard rows={locks} languages={languages}
              onChange={(row) => setLocks((current) => current.map((entry) => (entry.site_id === row.site_id ? row : entry)))} />
          )}

          {entry("studio.style") && (
            <section className="studio-card">
              <header><Icon name="palette" aria-hidden /><h4>{t("settings.section_appearance")}</h4></header>
              <label className="studio-field">
                <span className="studio-field-label">{t("settings.default_style")}</span>
                <StudioSelect value={styleFixed ? styles?.default ?? "" : valueOf("studio.style")} disabled={styleFixed}
                  ariaLabel={t("settings.default_style")} onChange={(value) => patch("studio.style", value)}
                  options={[
                    { value: "", label: t("settings.default_style_config") },
                    ...availableStyles(styles).map((style) => ({ value: style.key, label: style.name })),
                  ]} />
              </label>
              <p className="hint">{styleFixed ? t("settings.default_style_env") : t("settings.default_style_hint")}</p>
            </section>
          )}

          <section className="studio-card">
            <header><Icon name="history" aria-hidden /><h4>{t("settings.section_versions")}</h4></header>
            {switchRow("documents.autosave_enabled", t("settings.autosave"), t("settings.autosave_hint"))}
            <table className="studio-card-table">
              <thead>
                <tr>
                  <th />
                  <th>{t("settings.keep_recent")}</th>
                  <th>{t("settings.days")}</th>
                </tr>
              </thead>
              <tbody>
                {(["documents", "assets", "objects", "emails"] as const).map((kind) => (
                  <tr key={kind}>
                    <th scope="row">{{ documents: t("settings.kind_documents"), assets: "Assets", objects: t("settings.kind_objects"), emails: t("settings.kind_emails") }[kind]}</th>
                    <td>
                      <StudioInput type="number" min={1} aria-label={`${t("settings.keep_recent")} (${kind})`} value={valueOf(`versions.keep_steps_${kind}`)}
                        onChange={(event) => patch(`versions.keep_steps_${kind}`, numberOrNull(event.target.value))} />
                    </td>
                    <td>
                      <StudioInput type="number" min={1} aria-label={`${t("settings.days")} (${kind})`} value={valueOf(`versions.keep_days_${kind}`)}
                        onChange={(event) => patch(`versions.keep_days_${kind}`, numberOrNull(event.target.value))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">{t("settings.versions_retention_hint")}</p>
            <p className="hint">{t("settings.emails_retention_hint")}</p>
          </section>

          <section className="studio-card">
            <header><Icon name="delete_sweep" aria-hidden /><h4>{t("settings.section_recyclebin")}</h4></header>
            {switchRow("recyclebin.cleanup_enabled", t("settings.recyclebin_cleanup_enabled"), t("settings.recyclebin_hint"))}
            {numberField("recyclebin.keep_days", t("settings.recyclebin_keep_days"), 0, 3650)}
          </section>

          <section className="studio-card">
            <header><Icon name="delete_sweep" aria-hidden /><h4>{t("storage.title")}</h4></header>
            {switchRow("storage.cleanup_enabled", t("storage.cleanup"), t("storage.hint"))}
            {isAdmin && <StorageUsage />}
          </section>

          <section className="studio-card">
            <header><Icon name="account_tree" aria-hidden /><h4>{t("documents.navigation")}</h4></header>
            {numberField("tree.page_size", t("settings.tree_page_size"), 10, 100)}
            <p className="hint">{t("settings.tree_page_size_hint")}</p>
          </section>

          <section className="studio-card">
            <header><Icon name="bug_report" aria-hidden /><h4>Debug</h4></header>
            {switchRow("translations.debug", t("settings.debug_translations"), t("settings.debug_translations_hint"))}
            <label className="studio-field">
              <span className="studio-field-label">
                {entry("mail.debug_to")?.label ?? t("settings.debug_mail")}
                {mailSource && (
                  <span className="settings-source">{t("settings.effective_source")} {mailSource === "env" ? t("settings.source_env") : "Studio"}</span>
                )}
              </span>
              <StudioInput value={valueOf("mail.debug_to")} placeholder="adresse@example.test, zweite@example.test"
                onChange={(event) => patch("mail.debug_to", event.target.value)} />
            </label>
            <p className="hint">{t("settings.debug_mail_hint")}</p>
          </section>
        </div>
      </div>
    </AdminWorkspace>
  );
}

interface SiteDraft {
  mainDomain: string;
  redirectUnknown: boolean;
  errorDocumentId: number | null;
  mailFrom: string;
  mailProfile: string;
}

function siteDraftOf(site: SiteRow): SiteDraft {
  return {
    mainDomain: site.domains[0] ?? "",
    redirectUnknown: site.redirect_unknown_domains,
    errorDocumentId: site.error_document_id,
    mailFrom: site.mail_from ?? "",
    mailProfile: site.mail_profile ?? "",
  };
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
  const status = (row: ScheduleRow) => {
    if (row.running) return { tone: "is-primary", icon: "sync", label: t("settings.cronjobs_running") };
    if (row.last?.error) return { tone: "is-danger", icon: "error", label: t("common.error") };
    if (row.last) return { tone: "is-success", icon: "check", label: `${row.last.duration_ms} ms` };
    return { tone: "", icon: "schedule", label: "—" };
  };
  return (
    <div className="cron-page">
      <section className="cron-card">
        <header className="cron-card-head">
          <h3>{t("settings.section_cronjobs")}</h3>
          <span className="studio-pill">{rows.length}</span>
          <StudioButton icon="refresh" variant="icon-button" onClick={load} aria-label={t("settings.cronjobs_refresh")} title={t("settings.cronjobs_refresh")} />
        </header>
        <div className="cron-table-wrap">
          <table className="cron-table">
            <thead>
              <tr>
                <th>{t("settings.cronjobs_name")}</th>
                <th>{t("settings.cronjobs_schedule")}</th>
                <th>{t("settings.cronjobs_next_run")}</th>
                <th>{t("settings.cronjobs_last_run")}</th>
                <th>{t("settings.cronjobs_runs")}</th>
                <th aria-label={t("settings.cronjobs_run_now")} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const state = status(row);
                return (
                  <tr key={row.name}>
                    <td>
                      <span className="cron-name">{row.name}</span>
                      <span className="studio-pill cron-bundle">{row.bundle || "core"}</span>
                    </td>
                    <td><code className="cron-schedule">{row.schedule}</code></td>
                    <td>{row.next_run ? new Date(row.next_run).toLocaleString() : "—"}</td>
                    <td>
                      <span className={`studio-pill ${state.tone}`}>
                        <Icon name={state.icon} aria-hidden /> {state.label}
                      </span>
                      {row.last?.error && <span className="cron-error" title={row.last.error}>{row.last.error}</span>}
                    </td>
                    <td>{row.runs}{row.skipped > 0 ? <span className="cron-skipped" title={t("settings.cronjobs_runs")}> +{row.skipped}</span> : null}</td>
                    <td className="cron-actions">
                      <button
                        type="button"
                        className="cron-run"
                        disabled={busyName === row.name || row.running}
                        onClick={() => void runNow(row.name)}
                      >
                        <Icon name="play_arrow" aria-hidden /> {t("settings.cronjobs_run_now")}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="cron-card">
        <header className="cron-card-head">
          <h3>{t("settings.cronjobs_logs")}</h3>
          {live && <span className="cron-live"><span className="cron-live-dot" aria-hidden />Live</span>}
          <StudioButton
            variant="icon-button"
            onClick={() => setLive((value) => !value)}
            aria-label={live ? t("settings.cronjobs_pause") : t("settings.cronjobs_resume")}
            title={live ? t("settings.cronjobs_pause") : t("settings.cronjobs_resume")}
          >
            <Icon name={live ? "pause" : "play_arrow"} aria-hidden />
          </StudioButton>
        </header>
        {logs.length === 0 ? (
          <p className="hint cron-logs-empty">{t("settings.cronjobs_logs_empty")}</p>
        ) : (
          <div className="cron-log-console" role="log">
            {logs.map((entry, index) => (
              <div key={index} className={`cron-log-row cron-log-${entry.level}`}>
                <span className="cron-log-time">{new Date(entry.time).toLocaleTimeString()}</span>
                <span className="cron-log-job">{entry.job}</span>
                <span className="cron-log-message">{entry.message}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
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
      onError(t("languages.code_name_required"));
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
      <table className="studio-card-table language-table">
        <thead>
          <tr>
            <th>{t("languages.title")}</th>
            <th>{t("settings.mandatory_language")}</th>
            <th>{t("settings.fallbacks_label")}</th>
            <th aria-label={t("common.actions")} />
          </tr>
        </thead>
        <tbody>
          {languages.map((language) => (
            <tr key={language.code}>
              <td>
                <span className="language-cell">
                  <FlagIcon code={languageFlagCode(language.code)} />
                  <strong>{language.name}</strong>
                  <span className="hint">{language.code}</span>
                  {language.is_default && <span className="studio-pill is-primary">{t("settings.default_badge")}</span>}
                </span>
              </td>
              <td>
                <StudioSwitch
                  checked={language.is_mandatory}
                  disabled={busyCode === language.code}
                  ariaLabel={`${t("settings.mandatory_language")} (${language.name})`}
                  onChange={(next) => void save(language, { is_mandatory: next })}
                />
              </td>
              <td className="language-fallbacks">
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
              </td>
              <td>
                <StudioButton icon="delete"
                  className="icon-button danger"
                  title={t("settings.language_delete", { name: language.name })}
                  aria-label={t("settings.language_delete", { name: language.name })}
                  disabled={language.is_default || busyCode === language.code}
                  onClick={() => void remove(language)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
        <StudioInput
          placeholder={t("settings.language_name_hint")}
          aria-label={t("settings.language_name_hint")}
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
        />
        <StudioButton icon="add" disabled={!newCode.trim() || !newName.trim()} onClick={() => void create()}>
          {t("settings.language_add")}
        </StudioButton>
      </div>
      <p className="hint">{t("settings.fallbacks_hint")}</p>
    </div>
  );
}
