// URL sync for the studio tabs: every tab has its own admin URL and a
// reload reopens it (ARCHITECTURE.md §14).
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useTabsStore, type TabKind } from "./tabsStore";
import { useSdkStore } from "../sdk/sdkStore";

interface TabTarget {
  kind: TabKind;
  ref: number | string;
  title: string;
}

// pathForTab maps a tab to its admin URL.
export function pathForTab(tab: { kind: TabKind; ref: number | string }): string {
  switch (tab.kind) {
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
      return "/admin/objects-grid";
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
    case "settings":
      return "/admin/settings";
    case "translations":
      return "/admin/translations";
    case "thumbnails":
      if (String(tab.ref) === "new") return "/admin/thumbnails/new";
      if (Number(tab.ref) > 0) return `/admin/thumbnails/${tab.ref}`;
      return "/admin/thumbnails";
    case "recyclebin":
      return "/admin/recyclebin";
    case "plugin":
      return `/admin/plugin-view/${encodeURIComponent(String(tab.ref))}`;
    case "module":
      return `/admin/module/${encodeURIComponent(String(tab.ref))}`;
    default:
      return "/admin";
  }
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
  const [head, second] = rest;
  switch (head) {
    case "objects":
      if (second === "new") return { kind: "object", ref: 0, title: "Neues Objekt" };
      if (second) return { kind: "object", ref: Number(second), title: `Objekt ${second}` };
      return { kind: "dashboard", ref: 0, title: "Dashboard" };
    case "classes":
      if (second === "new") return { kind: "class", ref: 0, title: "Neue Klasse" };
      if (second) return { kind: "class", ref: Number(second), title: `Klasse ${second}` };
      return { kind: "class-list", ref: 0, title: "Klassen" };
    case "documents":
      if (second) return { kind: "document", ref: Number(second), title: `Seite ${second}` };
      return { kind: "document", ref: 0, title: "Neue Seite" };
    case "assets":
      if (second === "grid") return { kind: "asset-grid", ref: 0, title: "Assets" };
      if (second) return { kind: "asset", ref: Number(second), title: `Asset ${second}` };
      return null;
    case "objects-grid":
      return { kind: "object-grid", ref: 0, title: "Objekte" };
    case "languages":
      if (second === "new") return { kind: "language", ref: "", title: "Neue Sprache" };
      if (second) return { kind: "language", ref: second, title: `Sprache ${second}` };
      return { kind: "language-list", ref: 0, title: "Sprachen" };
    case "users":
      return { kind: "users", ref: 0, title: "Benutzer" };
    case "roles":
      return { kind: "roles", ref: 0, title: "Rollen" };
    case "tags":
      return { kind: "tags", ref: 0, title: "Tags" };
    case "predefined-properties":
      return { kind: "predefined-properties", ref: 0, title: "Vordefinierte Properties" };
    case "fieldcollections":
      if (second === "new") return { kind: "fieldcollections", ref: "new", title: "Neue Feldsammlung" };
      if (second) return { kind: "fieldcollections", ref: decodeURIComponent(second), title: `Feldsammlung ${decodeURIComponent(second)}` };
      return { kind: "fieldcollections", ref: "", title: "Feldsammlungen" };
    case "settings":
      return { kind: "settings", ref: 0, title: "Systemeinstellungen" };
    case "translations":
      return { kind: "translations", ref: 0, title: "Übersetzungen" };
    case "thumbnails":
      if (second === "new") return { kind: "thumbnails", ref: "new", title: "Neue Thumbnail-Konfiguration" };
      if (second) return { kind: "thumbnails", ref: Number(second), title: `Thumbnail ${second}` };
      return { kind: "thumbnails", ref: 0, title: "Thumbnails" };
    case "recyclebin":
      return { kind: "recyclebin", ref: 0, title: "Papierkorb" };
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
          const route = decodeURIComponent(second);
          if (!route) {
            console.error("Empty plugin tab route");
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

// useTabLocation keeps the URL and the tab state in sync: navigating
// opens the tab, opening a tab updates the URL. Reloads restore the tab.
export function useTabLocation() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const target = tabFromPath(location.pathname);
    if (target) {
      useTabsStore.getState().openTab(target);
    }
  }, [location.pathname]);

  return { navigate, location };
}

// useOpenTab opens a tab and navigates to its URL.
export function useOpenTab() {
  const navigate = useNavigate();
  return (tab: { kind: TabKind; ref: number | string; title: string }) => {
    useTabsStore.getState().openTab(tab);
    navigate(pathForTab(tab).replace(/^\/admin(?=\/|$)/, "") || "/");
  };
}
