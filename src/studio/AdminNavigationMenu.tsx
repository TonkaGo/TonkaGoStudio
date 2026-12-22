// AdminNavigationMenu: the free-standing flyout of the
// Verwaltungsbereich, hung off the gear button of the rail. Level one
// lists the groups (search on top), hovering or focusing a group opens
// its functions in a cascading second card; typing filters all
// functions into one flat list (Enter opens the first hit). The menu
// floats over the workspace, so admin pages keep their full width.
// Right-click pins an entry to the rail; extensions form the last group.
import { useT } from "./i18n";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "../api/client";
import * as api from "../api/endpoints";
import type { PluginRegistration } from "../api/endpoints";
import { useAuthStore } from "./auth/authStore";
import { messageOf } from "./shared/messages";
import { pushErrorToast, useToastStore } from "./ui/toastStore";
import { useSdkStore, type ModuleNavSpec } from "./sdk/sdkStore";
import { useRailPins } from "./railPins";
import { Icon } from "./ui/Icon";
import { StudioSearchInput } from "./ui/StudioFormElements";
import { ADMIN_RAIL_SPECS, adminSpecOf } from "./PluginRail";
import { useOpenTab } from "./workspace/tabRoutes";
import type { StudioTab, TabKind } from "./workspace/tabsStore";
import { useSchemaBulkStore } from "./features/schema/schemaBulkStore";

interface AdminLink {
  label: string;
  title: string;
  kind: TabKind;
  ref: number | string;
  icon?: string;
  /** Runs instead of opening a tab (bulk dialogs, cache). */
  action?: () => void;
  pinKey?: string;
}

interface AdminGroup {
  key: string;
  title: string;
  icon: string;
  links: AdminLink[];
}

function adminGroups(t: (text: string) => string): AdminGroup[] {
  return [
    {
      key: "configuration",
      title: t("layout.group_configuration"),
      icon: "settings",
      links: [
        { label: t("settings.title"), title: t("settings.title"), kind: "settings", ref: 0 },
        { label: t("website.title"), title: t("website.title"), kind: "website-settings", ref: 0 },
        { label: t("schema.bulk_export"), title: t("schema.bulk_export"), kind: "settings", ref: "schema-export", icon: "download" },
        { label: t("schema.bulk_import"), title: t("schema.bulk_import"), kind: "settings", ref: "schema-import", icon: "upload" },
      ],
    },
    {
      key: "structure",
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
      key: "localization",
      title: t("layout.group_localization"),
      icon: "public",
      links: [
        { label: t("languages.title"), title: t("languages.title"), kind: "language-list", ref: 0 },
        { label: t("translations.nav"), title: t("translations.nav"), kind: "translations", ref: 0 },
        { label: t("translation_status.title"), title: t("translation_status.title"), kind: "translation-status", ref: 0 },
      ],
    },
    {
      key: "users",
      title: t("layout.group_users_rights"),
      icon: "lock",
      links: [
        { label: t("users.nav"), title: t("users.title"), kind: "users", ref: 0 },
        { label: t("roles.nav"), title: t("roles.title"), kind: "roles", ref: 0 },
      ],
    },
    {
      key: "media",
      title: t("layout.group_media"),
      icon: "image",
      links: [
        { label: t("thumbnails.nav"), title: t("thumbnails.title"), kind: "thumbnails", ref: 0 },
        { label: t("video_thumbnails.nav"), title: t("video_thumbnails.title"), kind: "video-thumbnails", ref: 0 },
      ],
    },
    {
      key: "communication",
      title: t("layout.group_communication"),
      icon: "mail",
      links: [
        { label: t("notes.overview_title"), title: t("notes.overview_title"), kind: "notes", ref: 0 },
      ],
    },
    {
      key: "seo",
      title: t("layout.group_seo"),
      icon: "travel_explore",
      links: [
        { label: t("seo.robots_title"), title: t("seo.robots_title"), kind: "seo-robots", ref: 0 },
      ],
    },
    {
      key: "maintenance",
      title: t("layout.group_maintenance"),
      icon: "build",
      links: [
        { label: t("recyclebin.title"), title: t("recyclebin.title"), kind: "recyclebin", ref: 0 },
        { label: t("redirects.title"), title: t("redirects.title"), kind: "redirects", ref: 0 },
        { label: t("routes.title"), title: t("routes.title"), kind: "routes", ref: 0 },
        { label: t("settings.section_cronjobs"), title: t("settings.section_cronjobs"), kind: "cronjobs", ref: 0 },
      ],
    },
    {
      key: "logs",
      title: t("layout.group_logs"),
      icon: "receipt_long",
      links: [
        { label: t("eventlog.title"), title: t("eventlog.title"), kind: "eventlog", ref: 0 },
        { label: t("errorlog.title"), title: t("errorlog.title"), kind: "errorlog", ref: 0 },
        { label: t("emaillog.title"), title: t("emaillog.title"), kind: "emails", ref: 0 },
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
          // A group heading may name its own page differently.
          title: item.page_label || item.label,
          route: item.route,
          icon: item.icon || "extension",
          railKey: pluginRailKey(plugin.key, item.key),
          group: item.group || "",
          plugin: plugin.key,
          itemKey: item.key,
          parent: item.parent || "",
        }))
      : [{
          label: plugin.name,
          title: plugin.name,
          route: `/admin/plugins/${plugin.key}`,
          icon: "extension",
          railKey: pluginRailKey(plugin.key),
          group: "",
          plugin: plugin.key,
          itemKey: "",
          parent: "",
        }],
  );
}

export function AdminNavigationMenu({
  open,
  anchor,
  activeTab,
  onClose,
  onNavigate,
}: {
  open: boolean;
  /** The rail button the menu hangs off (positions the flyout). */
  anchor: HTMLElement | null;
  activeTab?: StudioTab;
  onClose: () => void;
  onNavigate: (kind: TabKind) => void;
}) {
  const t = useT();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [plugins, setPlugins] = useState<PluginRegistration[]>([]);
  const [pluginError, setPluginError] = useState<string | null>(null);
  const moduleNav = useSdkStore((state) => state.nav);
  const [query, setQuery] = useState("");
  const [hoverGroup, setHoverGroup] = useState<string | null>(null);
  const [subTop, setSubTop] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  // Keep the cascading card inside the viewport: lift it when its
  // bottom would run past the window edge.
  useLayoutEffect(() => {
    const sub = subRef.current;
    if (!sub) return;
    const overflow = sub.getBoundingClientRect().bottom - (window.innerHeight - 8);
    if (overflow > 0) sub.style.top = `${Math.max(0, subTop - overflow)}px`;
  }, [subTop, hoverGroup]);
  // Rail pinning: right-click an entry to pin/unpin it (stored per
  // user in the profile; the rail only shows entries the user may open).
  const pinned = useRailPins((state) => state.pinned);
  const pin = useRailPins((state) => state.pin);
  const unpin = useRailPins((state) => state.unpin);
  const [pinMenu, setPinMenu] = useState<{ key: string; label: string; x: number; y: number } | null>(null);
  const pinMenuRef = useRef<HTMLDivElement>(null);

  // Outside press / Escape: the pin menu closes first, then the flyout.
  useEffect(() => {
    if (!open) return;
    const press = (event: MouseEvent) => {
      const target = event.target as Node;
      if (pinMenuRef.current?.contains(target)) return;
      if (pinMenu) { setPinMenu(null); return; }
      if (menuRef.current?.contains(target) || anchor?.contains(target)) return;
      onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pinMenu) setPinMenu(null); else onClose();
    };
    window.addEventListener("mousedown", press);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", press);
      window.removeEventListener("keydown", key);
    };
  }, [open, pinMenu, anchor, onClose]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHoverGroup(null);
      setPinMenu(null);
      return;
    }
    setPluginError(null);
    void api.listPlugins().then(setPlugins).catch((err) => setPluginError(messageOf(err)));
  }, [open]);

  const clearCache = async () => {
    try {
      await apiFetch("/cache/clear", { method: "POST" }, csrfToken ?? "");
      useToastStore.getState().push(t("layout.cache_cleared"), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const groups = useMemo(() => {
    const permissionByKind = new Map(ADMIN_RAIL_SPECS.map((spec) => [spec.kind, spec.permission]));
    const base: AdminGroup[] = adminGroups(t)
      .map((group) => ({
        ...group,
        links: group.links
          .filter((link) => {
            const permission = permissionByKind.get(link.kind);
            return !permission || hasPermission(permission);
          })
          .map((link) => ({
            ...link,
            icon: link.icon ?? adminSpecOf(link.kind)?.icon ?? "chevron_right",
            pinKey: link.ref === "schema-export" || link.ref === "schema-import" ? undefined : `admin:${link.kind}`,
            action: link.ref === "schema-export" || link.ref === "schema-import"
              ? () => useSchemaBulkStore.getState().open(link.ref === "schema-import" ? "import" : "export")
              : undefined,
          })),
      }));
    const maintenance = base.find((group) => group.key === "maintenance");
    maintenance?.links.push({
      label: t("layout.clear_cache"),
      title: t("layout.clear_cache"),
      kind: "settings",
      ref: "cache",
      icon: "cleaning_services",
      action: () => void clearCache(),
      pinKey: undefined,
    });
    // Placement of plugin entries: a known `group` joins that studio
    // group (e.g. SEO); a navigation parent with children becomes a
    // group of its own (the parent page first, then its pages); only
    // entries without a valid assignment land in Extensions.
    const extensionLinks: AdminLink[] = [];
    const entries = pluginNavigationLinks(plugins, moduleNav);
    const toLink = (entry: (typeof entries)[number]): AdminLink => ({
      label: entry.title,
      title: entry.title,
      kind: "plugin" as TabKind,
      ref: entry.route,
      icon: entry.icon,
      pinKey: entry.railKey,
    });
    const builtinFor = (entry: (typeof entries)[number]): AdminGroup | undefined => {
      // Kinder erben die eingebaute Gruppe ihres Elterneintrags.
      const parent = entry.parent ? entries.find((other) => other.plugin === entry.plugin && other.itemKey === entry.parent) : undefined;
      const key = entry.group || parent?.group;
      return key ? base.find((group) => group.key === key) : undefined;
    };
    const pluginGroups = new Map<string, AdminGroup>();
    for (const entry of entries) {
      if (!entry.parent && entry.itemKey && !builtinFor(entry) && entries.some((other) => other.plugin === entry.plugin && other.parent === entry.itemKey)) {
        pluginGroups.set(`${entry.plugin}:${entry.itemKey}`, {
          key: `plugin:${entry.plugin}:${entry.itemKey}`,
          title: entry.label,
          icon: entry.icon || "extension",
          links: [toLink(entry)],
        });
      }
    }
    for (const entry of entries) {
      const builtin = builtinFor(entry);
      if (builtin) {
        builtin.links.push(toLink(entry));
        continue;
      }
      const own = pluginGroups.get(`${entry.plugin}:${entry.parent}`);
      if (entry.parent && own) {
        own.links.push(toLink(entry));
        continue;
      }
      if (!pluginGroups.has(`${entry.plugin}:${entry.itemKey}`)) extensionLinks.push(toLink(entry));
    }
    for (const entry of moduleNav) {
      const target = entry.group ? base.find((group) => group.key === entry.group)?.links : undefined;
      (target ?? extensionLinks).push({
        label: entry.label,
        title: entry.label,
        kind: "module" as TabKind,
        ref: entry.module,
        icon: entry.icon || "extension",
        pinKey: `module:${entry.module}`,
      });
    }
    // Extensions only exists while it has entries.
    return [...base, ...pluginGroups.values(), { key: "extensions", title: t("layout.extensions"), icon: "extension", links: extensionLinks }]
      .filter((group) => group.links.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, hasPermission, plugins, moduleNav]);

  if (!open) return null;

  const needle = query.trim().toLowerCase();
  const hits = needle
    ? groups.flatMap((group) => group.links
        .filter((link) => link.label.toLowerCase().includes(needle) || group.title.toLowerCase().includes(needle))
        .map((link) => ({ link, group })))
    : [];

  const activeKind = adminSpecOf(activeTab?.kind)?.kind ?? activeTab?.kind;
  const isActive = (link: AdminLink) => {
    if (link.action) return false;
    if (link.kind === "plugin" || link.kind === "module") return activeTab?.kind === link.kind && String(activeTab.ref) === String(link.ref);
    return activeKind === link.kind;
  };
  const groupHasActive = (group: AdminGroup) => group.links.some(isActive);

  const run = (link: AdminLink) => {
    if (link.action) {
      link.action();
    } else {
      openTab({ kind: link.kind, title: link.title, ref: link.ref });
      onNavigate(link.kind);
    }
    onClose();
  };

  const showGroup = (key: string, row: HTMLElement) => {
    setHoverGroup(key);
    const menuTop = menuRef.current?.getBoundingClientRect().top ?? 0;
    setSubTop(Math.max(0, row.getBoundingClientRect().top - menuTop - 8));
  };

  const linkButton = (link: AdminLink, hint?: string) => {
    const active = isActive(link);
    return (
      <button
        type="button"
        role="menuitem"
        key={`${link.kind}:${String(link.ref)}:${link.label}`}
        className={`admin-menu-link${active ? " is-active" : ""}`}
        aria-current={active ? "page" : undefined}
        title={link.title}
        onClick={() => run(link)}
        onContextMenu={link.pinKey ? (event) => {
          event.preventDefault();
          setPinMenu({ key: link.pinKey!, label: link.label, x: event.clientX, y: event.clientY });
        } : undefined}
      >
        <Icon name={link.icon ?? "chevron_right"} aria-hidden />
        <span className="admin-menu-label">{link.label}</span>
        {hint && <span className="admin-menu-hint">{hint}</span>}
        {link.pinKey && pinned.includes(link.pinKey) && <Icon name="push_pin" className="admin-menu-pinned" aria-hidden />}
      </button>
    );
  };

  const rect = anchor?.getBoundingClientRect();
  const style = rect
    ? { left: rect.right + 10, top: Math.max(8, Math.min(rect.top - 8, window.innerHeight - 480)) }
    : undefined;
  const subGroup = groups.find((group) => group.key === hoverGroup);

  return (
    <div ref={menuRef} className="admin-menu" style={style} role="dialog" aria-label={t("layout.administration")}>
      <div className="admin-menu-main">
        <div className="admin-menu-head">
          <strong>{t("layout.administration")}</strong>
        </div>
        <StudioSearchInput
          className="admin-menu-search"
          autoFocus
          placeholder={t("layout.admin_search")}
          aria-label={t("layout.admin_search")}
          clearLabel={t("layout.admin_search")}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setHoverGroup(null); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && hits[0]) run(hits[0].link);
          }}
        />
        {needle ? (
          <div className="admin-menu-list" role="menu">
            {hits.map(({ link, group }) => linkButton(link, group.title))}
            {hits.length === 0 && (
              <p className="admin-menu-empty">{t("layout.sidebar_empty")}</p>
            )}
          </div>
        ) : (
          <div className="admin-menu-list" role="menu">
            {groups.map((group) => (
              <button
                type="button"
                role="menuitem"
                key={group.key}
                aria-haspopup="menu"
                aria-expanded={hoverGroup === group.key}
                className={`admin-menu-group${hoverGroup === group.key ? " is-open" : ""}${groupHasActive(group) ? " has-active" : ""}`}
                onMouseEnter={(event) => showGroup(group.key, event.currentTarget)}
                onFocus={(event) => showGroup(group.key, event.currentTarget)}
                onClick={(event) => showGroup(group.key, event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight") {
                    event.preventDefault();
                    menuRef.current?.querySelector<HTMLButtonElement>(".admin-menu-sub .admin-menu-link")?.focus();
                  }
                }}
              >
                <Icon name={group.icon} aria-hidden />
                <span className="admin-menu-label">{group.title}</span>
                <span className="admin-menu-count">{group.links.length}</span>
                <Icon name="chevron_right" className="admin-menu-chevron" aria-hidden />
              </button>
            ))}
          </div>
        )}
      </div>
      {!needle && subGroup && (
        <div
          className="admin-menu-sub"
          role="menu"
          aria-label={subGroup.title}
          ref={subRef}
          style={{ top: subTop }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              menuRef.current?.querySelector<HTMLButtonElement>(".admin-menu-group.is-open")?.focus();
            }
          }}
        >
          <div className="admin-menu-sub-title">{subGroup.title}</div>
          {subGroup.key === "extensions" && pluginError && <p role="alert" className="hint">{pluginError}</p>}
          {subGroup.key === "extensions" && !pluginError && subGroup.links.length === 0 && (
            <p className="admin-menu-empty">{t("layout.no_extensions")}</p>
          )}
          {subGroup.links.map((link) => linkButton(link))}
        </div>
      )}
      {pinMenu && (
        <div ref={pinMenuRef} className="admin-pin-menu" role="menu" style={{ left: pinMenu.x, top: pinMenu.y }}>
          {pinned.includes(pinMenu.key) ? (
            <button type="button" role="menuitem" onClick={() => { unpin(pinMenu.key); setPinMenu(null); }}>
              <Icon name="push_pin" aria-hidden /> {t("rail.unpin")}
            </button>
          ) : (
            <button type="button" role="menuitem" onClick={() => { pin(pinMenu.key); setPinMenu(null); }}>
              <Icon name="push_pin" aria-hidden /> {t("rail.pin")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
