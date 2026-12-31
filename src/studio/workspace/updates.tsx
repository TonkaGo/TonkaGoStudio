// Newer versions of the installed parts: a symbol in the left bar and a panel
// on the dashboard. Both are only there when an update is available.
import { useEffect } from "react";
import { create } from "zustand";

import { getUpdates, type AvailableUpdate } from "../../api/dashboard";
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";
import { useOpenTab } from "./tabRoutes";

const REFRESH_MS = 3_600_000;

export const useUpdatesStore = create<{ updates: AvailableUpdate[] }>(() => ({ updates: [] }));

/** Loads the updates while an administrator is signed in. */
function useUpdateCheck(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    // Only a hint: a core without this endpoint has nothing to tell.
    const load = () => void getUpdates()
      .then((updates) => active && useUpdatesStore.setState({ updates }))
      .catch(() => undefined);
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
      useUpdatesStore.setState({ updates: [] });
    };
  }, [enabled]);
}

export function UpdateButton({ isAdmin }: { isAdmin: boolean }) {
  const t = useT();
  const openTab = useOpenTab();
  useUpdateCheck(isAdmin);
  const updates = useUpdatesStore((state) => state.updates);
  if (updates.length === 0) return null;
  const security = updates.some((update) => update.security);
  const label = security ? t("updates.security") : t("updates.title");
  return (
    <button
      type="button"
      className="studio-rail-button studio-error-log-button"
      aria-label={label}
      title={label}
      onClick={() => openTab({ kind: "dashboard", ref: 0, title: t("tabs.dashboard") })}
    >
      <Icon name="system_update_alt" />
      <span className={`studio-error-log-count${security ? "" : " is-info"}`}>{updates.length}</span>
    </button>
  );
}

export function UpdatesPanel() {
  const t = useT();
  const updates = useUpdatesStore((state) => state.updates);
  if (updates.length === 0) return null;
  const security = updates.some((update) => update.security);
  return (
    <section className={`dashboard-panel dashboard-updates${security ? " is-danger" : ""}`} role="status">
      <h3><Icon name="system_update_alt" aria-hidden /> {security ? t("updates.security") : t("updates.title")}</h3>
      <ul className="dashboard-legend">
        {updates.map((update) => (
          <li key={update.part}>
            {update.name} {update.installed} → <strong>{update.version}</strong>
            {update.security && <> <span className="studio-pill is-danger">{t("updates.security_mark")}</span></>}
          </li>
        ))}
      </ul>
      <p className="dashboard-stat-sub">{t("updates.hint", { command: "tonkago update" })}</p>
    </section>
  );
}
