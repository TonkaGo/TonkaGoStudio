// URL sync for the studio tabs: every tab has its own admin URL and a
// reload reopens it (ARCHITECTURE.md §14).
import { t } from "../i18n";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { panelFromSlug, panelSuffix } from "./panelRoutes";
import { bundleOf } from "./pluginPage";
import { useTabsStore, type StudioTab, type TabKind } from "./tabsStore";
import { useSdkStore } from "../sdk/sdkStore";

interface TabTarget {
  kind: TabKind;
  ref: number | string;
  title: string;
  /** Open section of an editor; empty for the first one. */
  panel?: string;
}

// pathForTab maps a tab to its admin URL.
export function pathForTab(tab: { kind: TabKind; ref: number | string; panel?: string }): string {
  return basePathForTab(tab) + (Number(tab.ref) > 0 ? panelSuffix(tab.kind, tab.panel) : "");
}

// studioPath is the same address for the router, which adds /admin itself.
export function studioPath(tab: { kind: TabKind; ref: number | string; panel?: string }): string {
  return pathForTab(tab).replace(/^\/admin(?=\/|$)/, "") || "/";
}

function basePathForTab(tab: { kind: TabKind; ref: number | string }): string {
  switch (tab.kind) {
    case "dashboard":
      return "/admin/dashboard";
    case "class-list":
      return "/admin/classes";
    case "class":
      return Number(tab.ref) > 0 ? `/admin/classes/${tab.ref}` : "/admin/classes/new";
    case "language-list":
      return "/admin/languages";
    case "object":
      return Number(tab.ref) > 0 ? `/admin/objects/${tab.ref}` : "/admin/objects/new";
    case "document":
      return `/admin/documents/${tab.ref}`;
    case "asset":
      return `/admin/assets/${tab.ref}`;
    case "asset-grid":
      return "/admin/assets-grid";
    case "object-grid":
      return Number(tab.ref) > 0 ? `/admin/objects-grid/${tab.ref}` : "/admin/objects-grid";
    case "language":
      return String(tab.ref) ? `/admin/languages/${tab.ref}` : "/admin/languages/new";
    case "users":
      return "/admin/users";
    case "roles":
      return "/admin/roles";
    case "tags":
      return "/admin/tags";
    case "predefined-properties":
      return "/admin/predefined-properties";
    case "fieldcollections":
      if (String(tab.ref) === "new") return "/admin/fieldcollections/new";
      if (String(tab.ref)) return `/admin/fieldcollections/${encodeURIComponent(String(tab.ref))}`;
      return "/admin/fieldcollections";
    case "selectoptions":
      if (String(tab.ref) === "new") return "/admin/select-options/new";
      if (String(tab.ref)) return `/admin/select-options/${encodeURIComponent(String(tab.ref))}`;
      return "/admin/select-options";
    case "quantityvalues":
      return "/admin/quantity-values";
    case "emails":
      return "/admin/emails";
    case "eventlog":
      return "/admin/event-log";
    case "translation-status":
      return "/admin/translation-status";
    case "errorlog":
      return "/admin/error-log";
    case "notes":
      return "/admin/notes";
    case "seo-robots":
      return "/admin/seo/robots";
    case "settings":
      return "/admin/settings";
    case "cronjobs":
      return "/admin/cronjobs";
    case "translations":
      return "/admin/translations";
    case "thumbnails":
      if (String(tab.ref) === "new") return "/admin/thumbnails/new";
      if (Number(tab.ref) > 0) return `/admin/thumbnails/${tab.ref}`;
      return "/admin/thumbnails";
    case "video-thumbnails":
      if (String(tab.ref) === "new") return "/admin/video-thumbnails/new";
      if (Number(tab.ref) > 0) return `/admin/video-thumbnails/${tab.ref}`;
      return "/admin/video-thumbnails";
    case "recyclebin":
      return "/admin/recyclebin";
    case "redirects":
      return "/admin/redirects";
    case "routes":
      return "/admin/routes";
    case "website-settings":
      return "/admin/website-settings";
    case "profile":
      return "/admin/profile";
    case "plugin":
      return pluginViewPath(String(tab.ref));
    case "module":
      return `/admin/module/${encodeURIComponent(String(tab.ref))}`;
    default:
      return "/admin";
  }
}

const PLUGIN_ROUTE_PREFIX = "/admin/plugins/";

// pluginViewPath is the studio URL of a plugin tab: the plugin route
// without its fixed prefix, e.g. /admin/plugin-view/ai/providers.
function pluginViewPath(route: string): string {
  if (!route.startsWith(PLUGIN_ROUTE_PREFIX)) return `/admin/plugin-view/${encodeURIComponent(route)}`;
  const segments = route.slice(PLUGIN_ROUTE_PREFIX.length).split("/");
  return `/admin/plugin-view/${segments.map(encodeURIComponent).join("/")}`;
}

// pluginRouteFromSegments is the inverse. A single segment starting with
// "/" is the former fully encoded form; those bookmarks keep working.
function pluginRouteFromSegments(segments: string[]): string {
  return segments[0].startsWith("/") ? segments[0] : PLUGIN_ROUTE_PREFIX + segments.join("/");
}

// tabFromPath parses an admin URL back into a tab target.
export function tabFromPath(pathname: string): TabTarget | null {
  const segments = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  // React Router removes the /admin basename from useLocation().pathname.
  if (segments[0] !== "admin") segments.unshift("admin");
  // Tolerate a doubled prefix such as /admin/admin/objects/2.
  while (segments[0] === "admin" && segments[1] === "admin") {
    segments.shift();
  }
  const rest = segments.slice(1);
  if (rest.length === 0) {
    return { kind: "dashboard", ref: 0, title: "Dashboard" };
  }
  const [head, second, third] = rest;
  switch (head) {
    case "dashboard":
      return { kind: "dashboard", ref: 0, title: "Dashboard" };
    case "objects":
      if (second === "new") return { kind: "object", ref: 0, title: t("objects.new") };
      if (second) return { kind: "object", ref: Number(second), title: t("objects.tab_title", { second: second }), panel: panelFromSlug(third) };
      return { kind: "dashboard", ref: 0, title: "Dashboard" };
    case "classes":
      if (second === "new") return { kind: "class", ref: 0, title: t("classes.new") };
      if (second) return { kind: "class", ref: Number(second), title: t("classes.tab_title", { second: second }) };
      return { kind: "class-list", ref: 0, title: t("classes.list_title") };
    case "documents":
      if (second) return { kind: "document", ref: Number(second), title: t("documents.tab_title", { second: second }), panel: panelFromSlug(third) };
      return { kind: "document", ref: 0, title: t("documents.new") };
    case "assets":
      if (second === "grid") return { kind: "asset-grid", ref: 0, title: t("layout.nav_assets") };
      if (second) return { kind: "asset", ref: Number(second), title: `Asset ${second}`, panel: panelFromSlug(third) };
      return null;
    case "assets-grid":
      // The URL pathForTab gives the asset grid; without this case a reload or
      // history step fell through to the dashboard.
      return { kind: "asset-grid", ref: 0, title: t("layout.nav_assets") };
    case "objects-grid":
      if (second) return { kind: "object-grid", ref: Number(second), title: t("objects.grid_title") };
      return { kind: "object-grid", ref: 0, title: t("objects.grid_title") };
    case "languages":
      if (second === "new") return { kind: "language", ref: "", title: t("languages.new") };
      if (second) return { kind: "language", ref: second, title: t("languages.tab_title", { second: second }) };
      return { kind: "language-list", ref: 0, title: t("languages.title") };
    case "emails":
      return { kind: "emails", ref: 0, title: t("emaillog.title") };
    case "event-log":
      return { kind: "eventlog", ref: 0, title: t("eventlog.title") };
    case "translation-status":
      return { kind: "translation-status", ref: 0, title: t("translation_status.title") };
    case "error-log":
      return { kind: "errorlog", ref: 0, title: t("errorlog.title") };
    case "notes":
      return { kind: "notes", ref: 0, title: t("notes.overview_title") };
    case "seo":
      if (second === "robots") return { kind: "seo-robots", ref: 0, title: t("seo.robots_title") };
      return { kind: "seo-robots", ref: 0, title: t("seo.robots_title") };
    case "users":
      return { kind: "users", ref: 0, title: t("users.title") };
    case "roles":
      return { kind: "roles", ref: 0, title: t("roles.title") };
    case "tags":
      return { kind: "tags", ref: 0, title: t("tags.title") };
    case "predefined-properties":
      return { kind: "predefined-properties", ref: 0, title: t("properties.nav") };
    case "fieldcollections":
      if (second === "new") return { kind: "fieldcollections", ref: "new", title: t("collections.new") };
      if (second) return { kind: "fieldcollections", ref: decodeURIComponent(second), title: t("collections.tab_title", { second: decodeURIComponent(second) }) };
      return { kind: "fieldcollections", ref: "", title: t("collections.title") };
    case "select-options":
      if (second === "new") return { kind: "selectoptions", ref: "new", title: t("selectoptions.new") };
      if (second) return { kind: "selectoptions", ref: decodeURIComponent(second), title: t("selectoptions.tab_title", { second: decodeURIComponent(second) }) };
      return { kind: "selectoptions", ref: "", title: t("selectoptions.title") };
    case "quantity-values":
      return { kind: "quantityvalues", ref: 0, title: t("quantityvalues.title") };
    case "settings":
      return { kind: "settings", ref: 0, title: t("settings.title") };
    case "cronjobs":
      return { kind: "cronjobs", ref: 0, title: t("settings.section_cronjobs") };
    case "translations":
      return { kind: "translations", ref: 0, title: t("translations.title") };
    case "thumbnails":
      if (second === "new") return { kind: "thumbnails", ref: "new", title: t("thumbnails.new") };
      if (second) return { kind: "thumbnails", ref: Number(second), title: `Thumbnail ${second}` };
      return { kind: "thumbnails", ref: 0, title: t("thumbnails.title") };
    case "video-thumbnails":
      if (second === "new") return { kind: "video-thumbnails", ref: "new", title: t("video_thumbnails.new") };
      if (second) return { kind: "video-thumbnails", ref: Number(second), title: `Video-Thumbnail ${second}` };
      return { kind: "video-thumbnails", ref: 0, title: t("video_thumbnails.title") };
    case "recyclebin":
      return { kind: "recyclebin", ref: 0, title: t("recyclebin.title") };
    case "redirects":
      return { kind: "redirects", ref: 0, title: t("redirects.title") };
    case "routes":
      return { kind: "routes", ref: 0, title: t("routes.title") };
    case "website-settings":
      return { kind: "website-settings", ref: 0, title: t("website.title") };
    case "profile":
      return { kind: "profile", ref: 0, title: t("profile.modal_title") };
    case "plugins":
      if (second) {
        const route = `/admin/${rest.join("/")}`;
        const label = rest.slice(1).join(" / ") || "Plugin";
        return { kind: "plugin", ref: route, title: label };
      }
      return null;
    case "plugin-view":
      if (second) {
        try {
          const route = pluginRouteFromSegments(rest.slice(1).map(decodeURIComponent));
          // Only registered plugin routes may open in the admin shell;
          // anything else (javascript:, external hosts) is refused so a
          // crafted admin URL cannot script the admin origin.
          if (!route.startsWith("/admin/plugins/")) {
            console.error("Invalid plugin tab route");
            return null;
          }
          const label = route.startsWith("/admin/plugins/") ? route.slice("/admin/plugins/".length) : route;
          return { kind: "plugin", ref: route, title: label.split("/").join(" / ") };
        } catch (error) {
          console.error("Invalid encoded plugin tab route:", error);
        }
      }
      return null;
    case "module":
      if (second) {
        const moduleKey = decodeURIComponent(second);
        const spec = useSdkStore.getState().tabs[moduleKey];
        return { kind: "module", ref: moduleKey, title: spec?.title ?? moduleKey };
      }
      return null;
    default:
      return { kind: "dashboard", ref: 0, title: "Dashboard" };
  }
}

const DASHBOARD_PATH = "/dashboard";

interface OpenTabs {
  tabs: StudioTab[];
  activeKey: string | null;
}

// tabAfterClose returns the tab that became active because the previous
// active tab was closed.
export function tabAfterClose(state: OpenTabs, previous: OpenTabs): StudioTab | undefined {
  if (state.activeKey === previous.activeKey || state.tabs.length >= previous.tabs.length) return undefined;
  if (state.tabs.some((tab) => tab.key === previous.activeKey)) return undefined;
  return state.tabs.find((tab) => tab.key === state.activeKey);
}

// useTabLocation keeps the URL and the tab state in sync: navigating
// opens the tab, opening a tab updates the URL. Reloads restore the tab.
export function useTabLocation() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const target = tabFromPath(location.pathname);
    if (target) {
      const store = useTabsStore.getState();
      if (target.kind === "plugin") {
        // Bundle pages name their tab themselves, the URL has only the route.
        const open = store.tabs.find((tab) => tab.key === `plugin:${target.ref}`);
        const active = store.tabs.find((tab) => tab.key === store.activeKey);
        if (!open && active?.kind === "plugin" && bundleOf(active.ref) === bundleOf(target.ref)) {
          // Back and forward between the sections of a bundle stay in its tab.
          store.moveTo(active.key, String(target.ref), active.title);
          return;
        }
        target.title = open?.title ?? target.title;
      }
      store.openTab(target);
      // /admin and unknown addresses show the dashboard under its own URL.
      if (target.kind === "dashboard" && location.pathname !== DASHBOARD_PATH) navigate(DASHBOARD_PATH, { replace: true });
    }
  }, [location.pathname]);

  // Closing the open tab shows another one: the URL follows it.
  useEffect(() => useTabsStore.subscribe((state, previous) => {
    const next = tabAfterClose(state, previous);
    if (next) navigate(studioPath(next), { replace: true });
  }), [navigate]);

  return { navigate, location };
}

// useOpenTab opens a tab and navigates to its URL.
export function useOpenTab() {
  const navigate = useNavigate();
  return (tab: { kind: TabKind; ref: number | string; title: string; panel?: string }) => {
    useTabsStore.getState().openTab(tab);
    // An open tab keeps its section unless the caller asks for one.
    navigate(studioPath(useTabsStore.getState().tabs.find((open) => open.key === `${tab.kind}:${tab.ref}`) ?? tab));
  };
}
