import { useT } from "./i18n";
import { useEffect, useRef, useState } from "react";

import { apiFetch } from "../api/client";
import * as api from "../api/endpoints";
import type { PluginRegistration } from "../api/endpoints";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./shared/messages";
import { pushErrorToast, useToastStore } from "./ui/toastStore";
import { useSdkStore, type ModuleNavSpec } from "./sdk/sdkStore";
import { useRailPins } from "./railPins";
import { Icon } from "./ui/Icon";
import { ADMIN_RAIL_SPECS } from "./PluginRail";
import { useOpenTab } from "./workspace/tabRoutes";
import type { TabKind } from "./workspace/tabsStore";
import { useSchemaBulkStore } from "./features/schema/schemaBulkStore";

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

function adminGroups(t: (text: string) => string): AdminGroup[] {
  return [
  {
    title: t("layout.group_configuration"),
    icon: "settings",
    links: [
      { label: t("settings.title"), title: t("settings.title"), kind: "settings", ref: 0 },
      { label: t("website.title"), title: t("website.title"), kind: "website-settings", ref: 0 },
      { label: t("schema.bulk_export"), title: t("schema.bulk_export"), kind: "settings", ref: "schema-export" },
      { label: t("schema.bulk_import"), title: t("schema.bulk_import"), kind: "settings", ref: "schema-import" },
    ],
  },
  {
    title: t("layout.group_structure"),
    icon: "category",
    links: [
      { label: t("classes.nav"), title: t("classes.nav"), kind: "class-list", ref: 0 },
      { label: t("collections.nav"), title: t("collections.nav"), kind: "fieldcollections", ref: "" },
      { label: t("selectoptions.nav"), title: t("selectoptions.nav"), kind: "selectoptions", ref: "" },
      { label: t("quantityvalues.nav"), title: t("quantityvalues.nav"), kind: "quantityvalues", ref: 0 },
      { label: t("tags.nav"), title: t("tags.nav"), kind: "tags", ref: 0 },
      { label: t("properties.nav"), title: t("properties.nav"), kind: "predefined-properties", ref: 0 },
    ],
  },
  {
    title: t("layout.group_localization"),
    icon: "public",
    links: [
      { label: t("languages.title"), title: t("languages.title"), kind: "language-list", ref: 0 },
      { label: t("translations.nav"), title: t("translations.nav"), kind: "translations", ref: 0 },
    ],
  },
  {
    title: t("layout.group_users_rights"),
    icon: "lock",
    links: [
      { label: t("users.nav"), title: t("users.title"), kind: "users", ref: 0 },
      { label: t("roles.nav"), title: t("roles.title"), kind: "roles", ref: 0 },
    ],
  },
  {
    title: t("layout.group_media"),
    icon: "image",
    links: [
      { label: t("thumbnails.nav"), title: t("thumbnails.title"), kind: "thumbnails", ref: 0 },
      { label: t("video_thumbnails.nav"), title: t("video_thumbnails.title"), kind: "video-thumbnails", ref: 0 },
    ],
  },
  {
    title: t("layout.group_communication"),
    icon: "mail",
    links: [{ label: t("emaillog.title"), title: t("emaillog.title"), kind: "emails", ref: 0 }],
  },
  {
    title: t("layout.group_maintenance"),
    icon: "build",
    links: [
      { label: t("recyclebin.title"), title: t("recyclebin.title"), kind: "recyclebin", ref: 0 },
      { label: t("redirects.title"), title: t("redirects.title"), kind: "redirects", ref: 0 },
      { label: t("settings.section_cronjobs"), title: t("settings.section_cronjobs"), kind: "cronjobs", ref: 0 },
    ],
  },
];
}

// pluginRailKey derives the stable pin key for a plugin navigation
// entry. It must match the key pluginRailItems builds for the rail:
// `plugin:<pluginKey>:<itemKey>` (fallback `plugin:<pluginKey>`).
export function pluginRailKey(pluginKey: string, itemKey?: string): string {
  return itemKey ? `plugin:${pluginKey}:${itemKey}` : `plugin:${pluginKey}`;
}

export function pluginNavigationLinks(plugins: PluginRegistration[], moduleNav: ModuleNavSpec[]) {
  const replacedPlugins = new Set(moduleNav.map((entry) => entry.replacesPlugin).filter(Boolean));
  return plugins.filter((plugin) => !replacedPlugins.has(plugin.key)).flatMap((plugin) =>
    plugin.navigation?.length
      ? plugin.navigation.map((item) => ({
          label: item.label,
          title: item.label,
          route: item.route,
          icon: item.icon || "extension",
          railKey: pluginRailKey(plugin.key, item.key),
        }))
      : [{
          label: plugin.name,
          title: plugin.name,
          route: `/admin/plugins/${plugin.key}`,
          icon: "extension",
          railKey: pluginRailKey(plugin.key),
        }],
  );
}

export function AdminNavigationMenu({ open, onClose, onNavigate }: Props) {
  const t = useT();
  const groups = adminGroups(t);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const permissionByKind = new Map(ADMIN_RAIL_SPECS.map((spec) => [spec.kind, spec.permission]));
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        const permission = permissionByKind.get(link.kind);
        return !permission || hasPermission(permission);
      }),
    }))
    .filter((group) => group.links.length > 0);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [plugins, setPlugins] = useState<PluginRegistration[]>([]);
  const [pluginError, setPluginError] = useState<string | null>(null);
  const moduleNav = useSdkStore((state) => state.nav);
  // Rail pinning: right-click a function to pin/unpin it (stored per
  // user in the profile; the rail only shows entries the user may open).
  const pinned = useRailPins((state) => state.pinned);
  const pin = useRailPins((state) => state.pin);
  const unpin = useRailPins((state) => state.unpin);
  const [pinMenu, setPinMenu] = useState<{ key: string; label: string; x: number; y: number } | null>(null);
  const pinMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pinMenu) return;
    const close = (event: MouseEvent) => {
      // Clicks inside the menu must reach their button (pin/unpin);
      // only outside presses close it.
      if (pinMenuRef.current?.contains(event.target as Node)) return;
      setPinMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPinMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [pinMenu]);
  const openPinMenu = (event: React.MouseEvent, key: string, label: string) => {
    event.preventDefault();
    setPinMenu({ key, label, x: event.clientX, y: event.clientY });
  };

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

  // The mass export/import entries open the modal over the current
  // view instead of navigating to a tab.
  const openBulkTransfer = (link: AdminLink) => {
    useSchemaBulkStore.getState().open(link.ref === "schema-import" ? "import" : "export");
    onNavigate("settings");
    onClose();
  };

  const clearCache = async () => {
    try {
      await apiFetch("/cache/clear", { method: "POST" }, csrfToken ?? "");
      useToastStore.getState().push(t("layout.cache_cleared"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const pluginLinks = pluginNavigationLinks(plugins, moduleNav);
  return (
    <div className="admin-navigation-backdrop" onClick={onClose}>
      <nav
        id="admin-navigation-menu"
        className="admin-navigation-menu"
        role="dialog"
        aria-label={t("layout.admin_extensions")}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-navigation-header">
          <h2>{t("layout.administration")}</h2>
          <button type="button" aria-label={t("layout.close_nav")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="admin-navigation-groups">
          {visibleGroups.map((group) => (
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
                    onClick={() => (link.ref === "schema-export" || link.ref === "schema-import" ? openBulkTransfer(link) : navigate(link))}
                    onContextMenu={(event) => openPinMenu(event, `admin:${link.kind}`, link.label)}
                  >
                    {link.label}
                  </button>
                ))}
                {group.title === t("layout.group_maintenance") && (
                  <button type="button" className="admin-navigation-link" onClick={() => void clearCache()}>
                    {t("layout.clear_cache")}
                  </button>
                )}
              </div>
            </section>
          ))}
          <section className="admin-navigation-group" aria-label={t("layout.extensions")}>
            <h3>
              <Icon name="extension" /> {t("layout.extensions")}
            </h3>
            <div className="admin-navigation-links">
              {pluginError && <p role="alert">{pluginError}</p>}
              {!pluginError && pluginLinks.length === 0 && moduleNav.length === 0 && <p className="tree-empty">{t("layout.no_extensions")}</p>}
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
                  onContextMenu={(event) => openPinMenu(event, plugin.railKey, plugin.label)}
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
                  onContextMenu={(event) => openPinMenu(event, `module:${entry.module}`, entry.label)}
                >
                  <Icon name={entry.icon || "extension"} /> {entry.label}
                </button>
              ))}
            </div>
          </section>
        </div>
        {pinMenu && (
          <div ref={pinMenuRef} className="admin-pin-menu" role="menu" style={{ left: pinMenu.x, top: pinMenu.y }}>
            {pinned.includes(pinMenu.key) ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => { unpin(pinMenu.key); setPinMenu(null); }}
              >
                <Icon name="push_pin" aria-hidden /> {t("rail.unpin")}
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => { pin(pinMenu.key); setPinMenu(null); }}
              >
                <Icon name="push_pin" aria-hidden /> {t("rail.pin")}
              </button>
            )}
          </div>
        )}
      </nav>
    </div>
  );
}
