import { useEffect, useState } from "react";
import { listPlugins, type PluginRegistration } from "../../../api/endpoints";
import { apiJson } from "../../../api/client";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { ReloadButton } from "../../ui/ReloadButton";
import { useOpenTab } from "../../workspace/tabRoutes";

interface Job { name: string; last?: { error?: string } }
interface Report {
  ready: boolean;
  jobs?: Job[];
  plugins?: PluginRegistration[];
  checked: Date;
}

async function readHealth(): Promise<Report> {
  const [db, jobs, plugins] = await Promise.allSettled([
    fetch("/readyz", { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) })
      .then(async response => response.ok && (await response.text()).trim() === "ready"),
    apiJson<Job[]>("/jobs/schedules"),
    listPlugins(),
  ]);
  return {
    ready: db.status === "fulfilled" && db.value,
    jobs: jobs.status === "fulfilled" ? jobs.value ?? [] : undefined,
    plugins: plugins.status === "fulfilled" ? plugins.value ?? [] : undefined,
    checked: new Date(),
  };
}

export function SystemHealth() {
  const t = useT();
  const openTab = useOpenTab();
  const [revision, refresh] = useState(0);
  const [report, setReport] = useState<Report>();
  useEffect(() => {
    let current = true;
    void readHealth().then(result => { if (current) setReport(result); });
    return () => { current = false; };
  }, [revision]);
  const failed = report?.jobs?.filter(job => job.last?.error);
  return (
    <section className="studio-card is-wide system-health">
      <header>
        <Icon name="monitor_heart" aria-hidden />
        <h4>{t("health.title")}</h4>
        <span className="studio-card-note">{report?.checked.toLocaleTimeString()}</span>
        <ReloadButton label={t("common.refresh")} disabled={!report} onReload={() => { setReport(undefined); refresh(r => r + 1); }} />
      </header>
      {!report ? <p role="status">{t("common.loading")}</p> : <>
        <dl className="system-health-facts">
          <div>
            <dt>{t("health.database")}</dt>
            <dd><span className={"studio-pill " + (report.ready ? "is-success" : "is-danger")}>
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
            {failed && failed.length > 0 && (
              <dd><span className="studio-pill is-danger">{t("common.error")} · {failed.map(job => job.name).join(", ")}</span></dd>
            )}
          </div>
        </dl>
        <h5>{t("health.bundles")} · {report.plugins?.length ?? t("common.error")}</h5>
        <ul className="system-health-bundles">
          {report.plugins?.map(plugin => (
            <li key={plugin.key}>
              <span>{plugin.name || plugin.key}</span>
              <span className="studio-pill">{plugin.version || "—"}</span>
              {plugin.version_notice && (
                <span className="system-health-notice" role="alert">{plugin.version_notice}</span>
              )}
            </li>
          ))}
        </ul>
      </>}
    </section>
  );
}
