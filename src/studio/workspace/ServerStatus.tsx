// Server part of the dashboard: memory, processor and disk of the machine
// and the size of the database. The core answers administrators only.
import { useEffect, useState } from "react";

import { getServerStats, type ServerStats } from "../../api/dashboard";
import { formatSize } from "../features/assets/assetDisplay";
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";

const REFRESH_MS = 5000;

/** Current figures, refreshed while the dashboard is visible. */
export function useServerStats(enabled: boolean): ServerStats | null {
  const [stats, setStats] = useState<ServerStats | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let loaded = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (!document.hidden) {
        try {
          const result = await getServerStats();
          if (!active) return;
          loaded = true;
          setStats(result);
        } catch {
          // A core without this endpoint: leave the area out, do not ask again.
          if (!loaded) return;
        }
      }
      if (active) timer = setTimeout(() => void load(), REFRESH_MS);
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled]);
  return enabled ? stats : null;
}

export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (part / total) * 100)) : 0;
}

interface MeterProps {
  icon: string;
  label: string;
  percent: number;
  /** Share of TonkaGo on the same scale as percent, laid over the bar. */
  appPercent?: number;
  value: string;
  sub: string;
}

function Meter({ icon, label, percent, appPercent, value, sub }: MeterProps) {
  const rounded = Math.round(percent);
  const level = rounded >= 90 ? " is-danger" : rounded >= 75 ? " is-warning" : "";
  return (
    <div className="dashboard-meter">
      <span className="dashboard-meter-head">
        <Icon name={icon} aria-hidden /> {label} <strong>{rounded} %</strong>
      </span>
      <span className="dashboard-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={rounded}>
        <span className={`dashboard-meter-fill${level}`} style={{ width: `${percent}%` }} />
        {appPercent !== undefined && <span className="dashboard-meter-app" style={{ width: `${Math.min(appPercent, percent)}%` }} />}
      </span>
      <span className="dashboard-stat-sub">{value}</span>
      <span className="dashboard-stat-sub">
        {appPercent !== undefined && <span className="dashboard-swatch is-app" aria-hidden />}
        {sub}
      </span>
    </div>
  );
}

export function ServerPanel({ system }: { system: NonNullable<ServerStats["system"]> }) {
  const t = useT();
  const memoryUsed = system.memory_total_bytes - system.memory_free_bytes;
  const diskUsed = system.disk_total_bytes - system.disk_free_bytes;
  // An older core does not send the size, a new one only after measuring it.
  const filesSize = system.app_disk_bytes ?? null;
  const used = (total: number, free: number) =>
    t("dashboard.server_used", { used: formatSize(total - free), total: formatSize(total) });
  return (
    <section className="dashboard-panel">
      <h3><Icon name="dns" aria-hidden /> {t("dashboard.server")}</h3>
      <div className="dashboard-meters">
        <Meter
          icon="memory"
          label={t("dashboard.server_memory")}
          percent={percentOf(memoryUsed, system.memory_total_bytes)}
          value={used(system.memory_total_bytes, system.memory_free_bytes)}
          appPercent={percentOf(system.app_memory_bytes, system.memory_total_bytes)}
          sub={t("dashboard.server_app_memory", {
            value: formatSize(system.app_memory_bytes),
            percent: percentOf(system.app_memory_bytes, memoryUsed).toFixed(1),
          })}
        />
        <Meter
          icon="speed"
          label={t("dashboard.server_cpu")}
          percent={system.cpu_percent}
          appPercent={system.app_cpu_percent}
          value={t("dashboard.server_cores", { count: system.cores })}
          sub={t("dashboard.server_app", { value: `${system.app_cpu_percent.toFixed(1)} %` })}
        />
        {system.disk_total_bytes > 0 && (
          <Meter
            icon="hard_drive"
            label={t("dashboard.server_disk")}
            percent={percentOf(diskUsed, system.disk_total_bytes)}
            appPercent={filesSize === null ? undefined : percentOf(filesSize, system.disk_total_bytes)}
            value={`${used(system.disk_total_bytes, system.disk_free_bytes)} · ${t("dashboard.server_free", { value: formatSize(system.disk_free_bytes) })}`}
            sub={filesSize === null ? "" : t("dashboard.server_app_disk", {
              value: formatSize(filesSize),
              percent: percentOf(filesSize, diskUsed).toFixed(1),
            })}
          />
        )}
      </div>
    </section>
  );
}

export function DatabaseSize({ database }: { database: ServerStats["database"] }) {
  const t = useT();
  const tableLabel = (name: string) => {
    const key = `dashboard.table_${name}`;
    const label = t(key);
    return label === key ? name : label;
  };
  return (
    <div className="dashboard-database">
      <p>{t("dashboard.database")} <strong>{formatSize(database.bytes)}</strong></p>
      <p className="dashboard-stat-sub">{t("dashboard.database_tables")}</p>
      <ul className="dashboard-legend">
        {database.tables.map((table) => (
          <li key={table.name} title={table.name}>{tableLabel(table.name)} <strong>{formatSize(table.bytes)}</strong></li>
        ))}
      </ul>
    </div>
  );
}

export function BackupSize({ backups, locale }: { backups: NonNullable<ServerStats["backups"]>; locale: string }) {
  const t = useT();
  return (
    <div className="dashboard-database">
      <p>{t("dashboard.backups")} <strong>{formatSize(backups.bytes)}</strong></p>
      <p className="dashboard-stat-sub">
        {t("dashboard.backups_state", { count: backups.count, date: new Date(backups.measured_at).toLocaleString(locale || undefined, { dateStyle: "medium", timeStyle: "short" }) })}
      </p>
    </div>
  );
}
