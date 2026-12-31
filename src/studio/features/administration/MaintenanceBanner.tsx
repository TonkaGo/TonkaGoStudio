// Reminder above the tabs while a website is locked for visitors.
import { useEffect } from "react";

import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useMaintenanceStore } from "./maintenanceStore";
import { StudioButton } from "../../ui/StudioButton";

const REFRESH_MS = 60_000;

export function MaintenanceBanner() {
  const t = useT();
  const openTab = useOpenTab();
  const rows = useMaintenanceStore((state) => state.rows);
  useEffect(() => {
    // Only a reminder: when it cannot be loaded, the next round tries again.
    const load = () => void useMaintenanceStore.getState().load().catch(() => undefined);
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    window.addEventListener("focus", load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, []);
  const locked = rows.filter((row) => row.enabled);
  if (!locked.length) return null;
  const all = locked.some((row) => row.site_id === 0);
  return (
    <div className="maintenance-banner" role="status">
      <Icon name="construction" aria-hidden />
      <span>{all ? t("maintenance.banner_all") : t("maintenance.banner_sites", { names: locked.map((row) => row.name).join(", ") })}</span>
      {locked.some((row) => row.editable) && (
        <StudioButton onClick={() => openTab({ kind: "settings", ref: 0, title: t("settings.title") })}>{t("maintenance.open_settings")}</StudioButton>
      )}
    </div>
  );
}
