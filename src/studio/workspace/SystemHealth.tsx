// System state on the dashboard: database, scheduled jobs and the versions of
// the core, the studio and the bundles. The core answers administrators only.
import { useEffect, useState } from "react";

import { apiJson } from "../../api/client";
import { getVersions, type InstalledVersions, type PartVersion } from "../../api/dashboard";
import { listPlugins, type PluginRegistration } from "../../api/endpoints";
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";
import { ReloadButton } from "../ui/ReloadButton";
import { useOpenTab } from "./tabRoutes";

interface Job { name: string; last?: { error?: string } }
interface Report {
  ready: boolean;
  jobs?: Job[];
  versions: InstalledVersions;
  /** What a bundle needs from the core or the studio, by bundle. */
  notices: Record<string, string>;
  checked: Date;
}

/** A core before 2026.12.5 names only the bundles. */
export function versionsOf(versions: InstalledVersions | undefined, plugins: PluginRegistration[]): InstalledVersions {
  return versions ?? {
    checked: true,
    parts: plugins.map(({ key, name, version }) => ({ part: key, name: name || key, installed: version, status: "unknown" })),
  };
}

async function readHealth(): Promise<Report> {
  const [db, jobs, plugins, versions] = await Promise.allSettled([
    fetch("/readyz", { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) })
      .then(async (response) => response.ok && (await response.text()).trim() === "ready"),
    apiJson<Job[]>("/jobs/schedules"),
    listPlugins(),
    getVersions(),
  ]);
  const bundles = plugins.status === "fulfilled" ? plugins.value ?? [] : [];
  return {
    ready: db.status === "fulfilled" && db.value,
    jobs: jobs.status === "fulfilled" ? jobs.value ?? [] : undefined,
    versions: versionsOf(versions.status === "fulfilled" ? versions.value : undefined, bundles),
    notices: Object.fromEntries(bundles.flatMap(({ key, version_notice }) => version_notice ? [[key, version_notice]] : [])),
    checked: new Date(),
  };
}

function VersionState({ part }: { part: PartVersion }) {
  const t = useT();
  if (part.status === "current") return <span className="studio-pill is-success">{t("health.current")}</span>;
  if (!part.version) return null;
  const security = part.status === "security";
  return (
    <span className={`studio-pill ${security ? "is-danger" : "is-primary"}`}>
      {security ? t("updates.security") : t("updates.title")}: {part.version}
    </span>
  );
}

export function VersionList({ versions, notices }: { versions: InstalledVersions; notices: Record<string, string> }) {
  const t = useT();
  return (
    <>
      <ul className="system-health-versions">
        {versions.parts.map((part) => (
          <li key={part.part}>
            <span>{part.name || part.part} <strong>{part.installed || "—"}</strong></span>
            <VersionState part={part} />
            {notices[part.part] && <span className="system-health-notice" role="alert">{notices[part.part]}</span>}
          </li>
        ))}
      </ul>
      {!versions.checked && <p className="dashboard-stat-sub">{t("health.check_off")}</p>}
    </>
  );
}

export function SystemHealth() {
  const t = useT();
  const openTab = useOpenTab();
  const [report, setReport] = useState<Report>();
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    void readHealth().then((result) => { if (current) setReport(result); });
    return () => { current = false; };
  }, [revision]);
  const failed = report?.jobs?.filter((job) => job.last?.error) ?? [];
  return (
    <section className="dashboard-panel system-health">
      <header>
        <h3><Icon name="monitor_heart" aria-hidden /> {t("health.title")}</h3>
        <span className="dashboard-stat-sub">{report?.checked.toLocaleTimeString()}</span>
        <ReloadButton label={t("common.refresh")} disabled={!report} onReload={() => { setReport(undefined); refresh((r) => r + 1); }} />
      </header>
      {!report ? <p role="status">{t("common.loading")}</p> : <>
        <VersionList versions={report.versions} notices={report.notices} />
        <dl className="system-health-facts">
          <div>
            <dt>{t("health.database")}</dt>
            <dd><span className={`studio-pill ${report.ready ? "is-success" : "is-danger"}`}>
              {report.ready ? t("health.ready") : t("common.error")}
            </span></dd>
          </div>
          <div>
            <dt>
              <a
                href="/admin/cronjobs"
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                  event.preventDefault();
                  openTab({ kind: "cronjobs", ref: 0, title: t("settings.section_cronjobs") });
                }}
              >
                {t("settings.section_cronjobs")} · {report.jobs?.length ?? t("common.error")}
              </a>
            </dt>
            {failed.length > 0 && (
              <dd><span className="studio-pill is-danger">{t("common.error")} · {failed.map((job) => job.name).join(", ")}</span></dd>
            )}
          </div>
        </dl>
      </>}
    </section>
  );
}
