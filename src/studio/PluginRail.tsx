import { useEffect, useRef, useState } from "react";

import { useT } from "./i18n";
import type { PluginRegistration } from "../api/endpoints";
import { useRailPins } from "./railPins";
import type { ModuleNavSpec } from "./sdk/sdkStore";
import { Icon } from "./ui/Icon";
import type { StudioTab } from "./workspace/tabsStore";

export interface PluginRailItem {
  key: string;
  label: string;
  icon: string;
  kind: "plugin" | "module" | "admin";
  ref: string;
  // Admin tab kind to open (admin items only).
  adminKind?: string;
}

export interface AdminRailSpec {
  kind: string;
  labelKey: string;
  icon: string;
  // Global permission required to see/open the entry ("" = everyone).
  permission: string;
}

// Pinnable administration entries (same set as the admin menu). The
// rail pin key is `admin:<kind>`; visibility follows the permission.
export const ADMIN_RAIL_SPECS: AdminRailSpec[] = [
  { kind: "settings", labelKey: "settings.title", icon: "settings", permission: "settings.manage" },
  { kind: "class-list", labelKey: "classes.nav", icon: "category", permission: "classes.manage" },
  { kind: "fieldcollections", labelKey: "collections.nav", icon: "library_books", permission: "classes.manage" },
  { kind: "selectoptions", labelKey: "selectoptions.nav", icon: "list", permission: "classes.manage" },
  { kind: "quantityvalues", labelKey: "quantityvalues.nav", icon: "straighten", permission: "classes.manage" },
  { kind: "tags", labelKey: "tags.nav", icon: "sell", permission: "" },
  { kind: "predefined-properties", labelKey: "properties.nav", icon: "science", permission: "classes.manage" },
  { kind: "language-list", labelKey: "languages.title", icon: "language", permission: "languages.manage" },
  { kind: "translations", labelKey: "translations.nav", icon: "translate", permission: "" },
  { kind: "translation-status", labelKey: "translation_status.title", icon: "g_translate", permission: "" },
  { kind: "users", labelKey: "users.nav", icon: "group", permission: "users.manage" },
  { kind: "roles", labelKey: "roles.nav", icon: "lock", permission: "users.manage" },
  { kind: "thumbnails", labelKey: "thumbnails.nav", icon: "image", permission: "" },
  { kind: "video-thumbnails", labelKey: "video_thumbnails.nav", icon: "movie", permission: "" },
  { kind: "emails", labelKey: "emaillog.title", icon: "mail", permission: "" },
  { kind: "notes", labelKey: "notes.overview_title", icon: "sticky_note_2", permission: "" },
  { kind: "recyclebin", labelKey: "recyclebin.title", icon: "delete_sweep", permission: "" },
  { kind: "cronjobs", labelKey: "settings.section_cronjobs", icon: "schedule", permission: "settings.manage" },
  { kind: "eventlog", labelKey: "eventlog.title", icon: "bolt", permission: "events.view" },
  // Not a grantable permission: administrators only.
  { kind: "errorlog", labelKey: "errorlog.title", icon: "error", permission: "admin" },
  { kind: "redirects", labelKey: "redirects.title", icon: "alt_route", permission: "settings.manage" },
  { kind: "routes", labelKey: "routes.title", icon: "signpost", permission: "settings.manage" },
  { kind: "seo-robots", labelKey: "seo.robots_title", icon: "manage_search", permission: "settings.manage" },
  { kind: "website-settings", labelKey: "website.title", icon: "tune", permission: "settings.manage" },
];

// adminSpecOf returns the rail spec (label key + icon) of an
// administration tab kind; page frames use it for their head.
export function adminSpecOf(kind: string | undefined): AdminRailSpec | undefined {
  if (!kind) return undefined;
  const normalized = kind === "class" ? "class-list" : kind === "language" ? "language-list" : kind;
  return ADMIN_RAIL_SPECS.find((spec) => spec.kind === normalized);
}

// adminRailItems builds the pinnable administration entries the
// caller may see (admins see all; others need the entry permission).
export function adminRailItems(
  resolveLabel: (key: string) => string,
  hasPermission: (permission: string) => boolean,
): PluginRailItem[] {
  return ADMIN_RAIL_SPECS
    .filter((spec) => spec.permission === "" || hasPermission(spec.permission))
    .map((spec) => ({
      key: `admin:${spec.kind}`,
      label: resolveLabel(spec.labelKey),
      icon: spec.icon,
      kind: "admin" as const,
      ref: spec.kind,
      adminKind: spec.kind,
    }));
}

export function pluginRailItems(plugins: PluginRegistration[], nav: ModuleNavSpec[]): PluginRailItem[] {
  const replaced = new Set(nav.map((entry) => entry.replacesPlugin).filter(Boolean));
  // Every navigation entry is pinnable now (pinning is the user's
  // choice, stored per profile); the old `sidebar: true` manifest
  // flag no longer gates visibility in the rail.
  const iframeItems: PluginRailItem[] = plugins
    .filter((plugin) => !replaced.has(plugin.key))
    .flatMap((plugin) => plugin.navigation?.length
      ? plugin.navigation.map((item) => ({
          key: `plugin:${plugin.key}:${item.key}`,
          label: item.page_label || item.label,
          icon: item.icon || "extension",
          kind: "plugin" as const,
          ref: item.route,
        }))
      : [{
          key: `plugin:${plugin.key}`,
          label: plugin.name,
          icon: "extension",
          kind: "plugin" as const,
          ref: `/admin/plugins/${plugin.key}`,
        }]);
  const moduleItems: PluginRailItem[] = nav.map((entry) => ({
    // Pin key and tab ref both use the module id, so a pinned entry
    // matches its tab regardless of the nav entry key.
    key: `module:${entry.module}`,
    label: entry.label,
    icon: entry.icon || "extension",
    kind: "module",
    ref: entry.module,
  }));
  return [...iframeItems, ...moduleItems];
}

export function PluginRail({
  items,
  activeTab,
  onOpen,
}: {
  items: PluginRailItem[];
  activeTab: StudioTab | undefined;
  onOpen: (item: PluginRailItem) => void;
}) {
  const t = useT();
  const pinned = useRailPins((state) => state.pinned);
  const unpin = useRailPins((state) => state.unpin);
  const move = useRailPins((state) => state.move);
  const reorder = useRailPins((state) => state.reorder);
  const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Pinned order wins; entries without rights never arrive here
  // (the caller filters by rights before pinning is offered).
  const byKey = new Map(items.map((item) => [item.key, item]));
  const ordered = pinned
    .map((key) => byKey.get(key))
    .filter((item): item is PluginRailItem => item !== undefined);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", escape);
    };
  }, [menu]);

  if (ordered.length === 0) return null;
  const menuItem = menu ? byKey.get(menu.key) : undefined;
  const menuIndex = menu ? pinned.indexOf(menu.key) : -1;

  return (
    <div className="studio-rail-group studio-rail-plugins">
      {ordered.map((item, index) => {
        const active = activeTab?.kind === item.kind && activeTab.ref === item.ref;
        return (
          <button
            key={item.key}
            type="button"
            draggable
            className={`studio-rail-button studio-rail-pinned ${active ? "rail-button-active" : ""} ${dragIndex === index ? "rail-dragging" : ""}`}
            aria-label={item.label}
            title={item.label}
            aria-pressed={active}
            onClick={() => onOpen(item)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ key: item.key, x: event.clientX, y: event.clientY });
            }}
            onDragStart={(event) => {
              setDragIndex(index);
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", item.key);
            }}
            onDragEnd={() => setDragIndex(null)}
            onDragOver={(event) => {
              if (dragIndex === null || dragIndex === index) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragIndex !== null && dragIndex !== index) reorder(dragIndex, index);
              setDragIndex(null);
            }}
          >
            <Icon name={item.icon} />
          </button>
        );
      })}
      {menu && menuItem && (
        <div
          ref={menuRef}
          className="studio-rail-menu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex <= 0}
            onClick={() => { move(menuItem.key, -1); setMenu(null); }}
          >
            <Icon name="arrow_upward" aria-hidden /> {t("rail.move_up")}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex < 0 || menuIndex >= pinned.length - 1}
            onClick={() => { move(menuItem.key, 1); setMenu(null); }}
          >
            <Icon name="arrow_downward" aria-hidden /> {t("rail.move_down")}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => { unpin(menuItem.key); setMenu(null); }}
          >
            <Icon name="push_pin" aria-hidden /> {t("rail.unpin")}
          </button>
        </div>
      )}
    </div>
  );
}
