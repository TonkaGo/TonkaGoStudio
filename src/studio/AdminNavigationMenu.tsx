import { useEffect, useState } from "react";

import { apiFetch } from "../api/client";
import * as api from "../api/endpoints";
import type { PluginRegistration } from "../api/endpoints";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./shared/messages";
import { useSdkStore, type ModuleNavSpec } from "./sdk/sdkStore";
import { Icon } from "./ui/Icon";
import { useOpenTab } from "./workspace/tabRoutes";
import type { TabKind } from "./workspace/tabsStore";

interface AdminLink {
  label: string;
  title: string;
  kind: TabKind;
  ref: number | string;
}

interface AdminGroup {
  title: string;
  icon: string;
  links: AdminLink[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (kind: TabKind) => void;
}

const adminGroups: AdminGroup[] = [
  {
    title: "Konfiguration",
    icon: "settings",
    links: [{ label: "Systemeinstellungen", title: "Systemeinstellungen", kind: "settings", ref: 0 }],
  },
  {
    title: "Struktur",
    icon: "category",
    links: [
      { label: "Klassen", title: "Klassen", kind: "class-list", ref: 0 },
      { label: "Feldsammlungen", title: "Feldsammlungen", kind: "fieldcollections", ref: "" },
      { label: "Tags", title: "Tags", kind: "tags", ref: 0 },
      { label: "Vordefinierte Properties", title: "Vordefinierte Properties", kind: "predefined-properties", ref: 0 },
    ],
  },
  {
    title: "Lokalisierung",
    icon: "public",
    links: [
      { label: "Sprachen", title: "Sprachen", kind: "language-list", ref: 0 },
      { label: "Übersetzungen", title: "Übersetzungen", kind: "translations", ref: 0 },
    ],
  },
  {
    title: "Benutzer & Rechte",
    icon: "lock",
    links: [
      { label: "Benutzerverwaltung", title: "Benutzer", kind: "users", ref: 0 },
      { label: "Rollen & Rechte", title: "Rollen", kind: "roles", ref: 0 },
    ],
  },
  {
    title: "Medien",
    icon: "image",
    links: [{ label: "Thumbnail-Konfigurationen", title: "Thumbnails", kind: "thumbnails", ref: 0 }],
  },
  {
    title: "Kommunikation",
    icon: "mail",
    links: [{ label: "E-Mail-Log", title: "E-Mail-Log", kind: "emails", ref: 0 }],
  },
  {
    title: "Wartung",
    icon: "build",
    links: [{ label: "Papierkorb", title: "Papierkorb", kind: "recyclebin", ref: 0 }],
  },
];

export function pluginNavigationLinks(plugins: PluginRegistration[], moduleNav: ModuleNavSpec[]) {
  const replacedPlugins = new Set(moduleNav.map((entry) => entry.replacesPlugin).filter(Boolean));
  return plugins.filter((plugin) => !replacedPlugins.has(plugin.key)).flatMap((plugin) =>
    plugin.navigation?.length
      ? plugin.navigation.map((item) => ({
          label: item.label,
          title: item.label,
          route: item.route,
          icon: item.icon || "extension",
        }))
      : [{
          label: plugin.name,
          title: plugin.name,
          route: `/admin/plugins/${plugin.key}`,
          icon: "extension",
        }],
  );
}

export function AdminNavigationMenu({ open, onClose, onNavigate }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [plugins, setPlugins] = useState<PluginRegistration[]>([]);
  const [pluginError, setPluginError] = useState<string | null>(null);
  const [cacheMessage, setCacheMessage] = useState<{ text: string; error: boolean } | null>(null);
  const moduleNav = useSdkStore((state) => state.nav);

  useEffect(() => {
    if (!open) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setPluginError(null);
    void api.listPlugins().then(setPlugins).catch((err) => setPluginError(messageOf(err)));
  }, [open]);

  if (!open) {
    return null;
  }

  const navigate = (link: AdminLink) => {
    openTab({ kind: link.kind, title: link.title, ref: link.ref });
    onNavigate(link.kind);
    onClose();
  };

  const clearCache = async () => {
    setCacheMessage(null);
    try {
      await apiFetch("/cache/clear", { method: "POST" }, csrfToken ?? "");
      setCacheMessage({ text: "Cache geleert.", error: false });
    } catch (err) {
      setCacheMessage({ text: messageOf(err), error: true });
    }
  };

  const pluginLinks = pluginNavigationLinks(plugins, moduleNav);
  return (
    <div className="admin-navigation-backdrop" onClick={onClose}>
      <nav
        id="admin-navigation-menu"
        className="admin-navigation-menu"
        role="dialog"
        aria-label="Verwaltung und Erweiterungen"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-navigation-header">
          <h2>Verwaltung</h2>
          <button type="button" aria-label="Navigation schließen" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="admin-navigation-groups">
          {adminGroups.map((group) => (
            <section className="admin-navigation-group" key={group.title}>
              <h3>
                <Icon name={group.icon} /> {group.title}
              </h3>
              <div className="admin-navigation-links">
                {group.links.map((link) => (
                  <button
                    type="button"
                    className="admin-navigation-link"
                    key={`${link.kind}:${link.title}`}
                    onClick={() => navigate(link)}
                  >
                    {link.label}
                  </button>
                ))}
                {group.title === "Wartung" && (
                  <button type="button" className="admin-navigation-link" onClick={() => void clearCache()}>
                    Cache leeren
                  </button>
                )}
              </div>
            </section>
          ))}
          <section className="admin-navigation-group" aria-label="Erweiterungen">
            <h3>
              <Icon name="extension" /> Erweiterungen
            </h3>
            <div className="admin-navigation-links">
              {pluginError && <p role="alert">{pluginError}</p>}
              {!pluginError && pluginLinks.length === 0 && moduleNav.length === 0 && <p className="tree-empty">Keine Erweiterungen installiert</p>}
              {pluginLinks.map((plugin) => (
                <button
                  key={plugin.route}
                  type="button"
                  className="admin-navigation-link"
                  onClick={() => navigate({
                    kind: "plugin",
                    label: plugin.label,
                    title: plugin.title,
                    ref: plugin.route,
                  })}
                >
                  <Icon name={plugin.icon} /> {plugin.label}
                </button>
              ))}
              {moduleNav.map((entry) => (
                <button
                  key={`module:${entry.key}`}
                  type="button"
                  className="admin-navigation-link"
                  onClick={() => navigate({
                    kind: "module",
                    label: entry.label,
                    title: entry.label,
                    ref: entry.module,
                  })}
                >
                  <Icon name={entry.icon || "extension"} /> {entry.label}
                </button>
              ))}
            </div>
          </section>
        </div>
        {cacheMessage && (
          <p className={cacheMessage.error ? "hint" : "ok"} role={cacheMessage.error ? "alert" : "status"}>
            {cacheMessage.text}
          </p>
        )}
      </nav>
    </div>
  );
}
