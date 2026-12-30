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

export function usedPercent(total: number, free: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (1 - free / total) * 100)) : 0;
}

function Meter({ icon, label, percent, value, sub }: { icon: string; label: string; percent: number; value: string; sub: string }) {
  const rounded = Math.round(percent);
  const level = rounded >= 90 ? " is-danger" : rounded >= 75 ? " is-warning" : "";
  return (
    <div className="dashboard-meter">
      <span className="dashboard-meter-head">
        <Icon name={icon} aria-hidden /> {label} <strong>{rounded} %</strong>
      </span>
      <span className="dashboard-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={rounded}>
        <span className={`dashboard-meter-fill${level}`} style={{ width: `${percent}%` }} />
      </span>
      <span className="dashboard-stat-sub">{value}</span>
      <span className="dashboard-stat-sub">{sub}</span>
    </div>
  );
}

export function ServerPanel({ system }: { system: NonNullable<ServerStats["system"]> }) {
  const t = useT();
  const used = (total: number, free: number) =>
    t("dashboard.server_used", { used: formatSize(total - free), total: formatSize(total) });
  return (
    <section className="dashboard-panel">
      <h3><Icon name="dns" aria-hidden /> {t("dashboard.server")}</h3>
      <div className="dashboard-meters">
        <Meter
          icon="memory"
          label={t("dashboard.server_memory")}
          percent={usedPercent(system.memory_total_bytes, system.memory_free_bytes)}
          value={used(system.memory_total_bytes, system.memory_free_bytes)}
          sub={t("dashboard.server_app", { value: formatSize(system.app_memory_bytes) })}
        />
        <Meter
          icon="speed"
          label={t("dashboard.server_cpu")}
          percent={system.cpu_percent}
          value={t("dashboard.server_cores", { count: system.cores })}
          sub={t("dashboard.server_app", { value: `${system.app_cpu_percent.toFixed(1)} %` })}
        />
        {system.disk_total_bytes > 0 && (
          <Meter
            icon="hard_drive"
            label={t("dashboard.server_disk")}
            percent={usedPercent(system.disk_total_bytes, system.disk_free_bytes)}
            value={used(system.disk_total_bytes, system.disk_free_bytes)}
            sub={t("dashboard.server_free", { value: formatSize(system.disk_free_bytes) })}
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
