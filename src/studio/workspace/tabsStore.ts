// Open tabs and unsaved-changes state of the TonkaGo-Studio workspace.
// Tabs are keyed by `${kind}:${id}` so reopening focuses the same tab; a
// dirty flag blocks closing until the user confirms.
import { create } from "zustand";

import { apiFetch } from "../../api/client";
import { useAuthStore } from "../auth/authStore";

export type TabKind =
  | "dashboard"
  | "class-list"
  | "class"
  | "language-list"
  | "object"
  | "language"
  | "users"
  | "roles"
  | "tags"
  | "predefined-properties"
  | "fieldcollections"
  | "selectoptions"
  | "quantityvalues"
  | "emails"
  | "eventlog"
  | "errorlog"
  | "notes"
  | "seo-robots"
  | "settings"
  | "cronjobs"
  | "translations"
  | "translation-status"
  | "asset"
  | "document"
  | "asset-grid"
  | "object-grid"
  | "thumbnails"
  | "video-thumbnails"
  | "recyclebin"
  | "redirects"
  | "routes"
  | "website-settings"
  | "profile"
  | "plugin"
  | "module";

export interface StudioTab {
  key: string;
  kind: TabKind;
  title: string;
  ref: number | string; // object or class id; 0 for dashboard; language code
  dirty: boolean;
  // Open section of a document, object or asset; unset or empty shows
  // the first one. It is part of the URL (panelRoutes.ts).
  panel?: string;
  // Pinned tabs stay in front and do not scroll away.
  pinned?: boolean;
}

// More pinned tabs would leave too little room for the others.
export const MAX_PINNED_TABS = 2;

const pinnedFirst = (tabs: StudioTab[]) => [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)];

// PersistedTab is the stored form of one open tab (profile sync).
export interface PersistedTab {
  kind: TabKind;
  ref: number | string;
  title: string;
  pinned?: boolean;
}

const VALID_TAB_KINDS = new Set<string>([
  "dashboard", "class-list", "class", "language-list", "object", "language",
  "users", "roles", "tags", "predefined-properties", "fieldcollections",
  "selectoptions", "quantityvalues", "emails", "eventlog", "errorlog", "notes", "seo-robots", "settings", "cronjobs",
  "translations", "translation-status", "asset", "document", "asset-grid", "object-grid",
  "thumbnails", "video-thumbnails", "recyclebin", "redirects", "routes", "website-settings",
  "profile", "plugin", "module",
]);

// moveTab relocates one tab next to the target (after = insert right
// of the target). Pure: the tab strip's drag & drop calls this.
export function moveTab(tabs: StudioTab[], fromKey: string, targetKey: string, after: boolean): StudioTab[] {
  if (fromKey === targetKey) return tabs;
  const from = tabs.findIndex((tab) => tab.key === fromKey);
  const without = tabs.filter((tab) => tab.key !== fromKey);
  let to = without.findIndex((tab) => tab.key === targetKey);
  if (from < 0 || to < 0) return tabs;
  if (after) to += 1;
  without.splice(to, 0, tabs[from]);
  return without;
}

// Documents, assets and objects carry their path as title. Links that know
// only the ID open them with a placeholder such as "Asset 3".
const isPath = (title: string) => title.startsWith("/");

// tabName is the visible name: the key of an element, otherwise the title.
export function tabName(tab: Pick<StudioTab, "kind" | "title">): string {
  if (tab.kind !== "document" && tab.kind !== "asset" && tab.kind !== "object") return tab.title;
  return tab.title.split("/").filter(Boolean).pop() ?? tab.title;
}

interface TabsState {
  tabs: StudioTab[];
  activeKey: string | null;
  openTab: (tab: Omit<StudioTab, "dirty" | "key">) => void;
  // The editor knows the path once the element is loaded.
  setTitle: (key: string, title: string) => void;
  setPanel: (key: string, panel: string | undefined) => void;
  // A bundle page moved to another of its routes: the tab follows. If that
  // route is open already, the two tabs become one.
  moveTo: (key: string, ref: string, title: string) => void;
  setActive: (key: string) => void;
  setDirty: (key: string, dirty: boolean) => void;
  closeTab: (key: string) => boolean; // false when blocked by unsaved changes
  // Closes every given clean tab and keeps dirty ones open; returns the
  // keys that stay open because they have unsaved changes.
  closeTabs: (keys: string[]) => string[];
  forceClose: (key: string) => void;
  persistEnabled: boolean;
  hydrated: boolean;
  restoreTabs: (tabs: PersistedTab[], activeKey: string | null) => void;
  markHydrated: () => void;
  setPersistEnabled: (enabled: boolean) => void;
  reorderTab: (key: string, targetKey: string, after: boolean) => void;
  // Pinning beyond MAX_PINNED_TABS changes nothing.
  setPinned: (key: string, pinned: boolean) => void;
}

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [{ key: "dashboard:0", kind: "dashboard", title: "Dashboard", ref: 0, dirty: false }],
  activeKey: "dashboard:0",
  persistEnabled: true,
  hydrated: false,

  openTab: (tab) => {
    const key = `${tab.kind}:${tab.ref}`;
    const existing = get().tabs.find((candidate) => candidate.key === key);
    if (existing) {
      set((state) => ({
        activeKey: key,
        tabs: state.tabs.map((candidate) =>
          candidate.key === key ? { ...candidate, title: isPath(candidate.title) && !isPath(tab.title) ? candidate.title : tab.title, panel: tab.panel ?? candidate.panel } : candidate,
        ),
      }));
      return;
    }
    set((state) => ({
      tabs: [...state.tabs, { ...tab, key, dirty: false }],
      activeKey: key,
    }));
  },

  setActive: (key) => set({ activeKey: key }),

  setTitle: (key, title) =>
    set((state) =>
      state.tabs.some((tab) => tab.key === key && tab.title !== title)
        ? { tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, title } : tab)) }
        : state,
    ),

  moveTo: (key, ref, title) =>
    set((state) => {
      const tab = state.tabs.find((candidate) => candidate.key === key);
      if (!tab) return state;
      const next = `${tab.kind}:${ref}`;
      if (next === key && tab.title === title) return state;
      return {
        tabs: state.tabs
          .filter((candidate) => candidate.key === key || candidate.key !== next)
          .map((candidate) => (candidate.key === key ? { ...candidate, key: next, ref, title } : candidate)),
        activeKey: state.activeKey === key ? next : state.activeKey,
      };
    }),

  setPanel: (key, panel) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, panel } : tab)),
    })),

  setDirty: (key, dirty) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.key === key ? { ...tab, dirty } : tab)),
    })),

  closeTab: (key) => {
    const tab = get().tabs.find((candidate) => candidate.key === key);
    if (tab?.dirty) {
      return false;
    }
    get().forceClose(key);
    return true;
  },

  closeTabs: (keys) => {
    const wanted = new Set(keys);
    const state = get();
    const openTabs = state.tabs.filter((tab) => tab.dirty && wanted.has(tab.key)).map((tab) => tab.key);
    const closing = state.tabs.filter((tab) => !tab.dirty && wanted.has(tab.key));
    if (closing.length > 0) {
      set((current) => {
        const closingKeys = new Set(closing.map((tab) => tab.key));
        const tabs = current.tabs.filter((tab) => !closingKeys.has(tab.key));
        let activeKey = current.activeKey;
        if (activeKey && closingKeys.has(activeKey)) {
          activeKey = tabs.length > 0 ? tabs[tabs.length - 1].key : null;
        }
        return { tabs, activeKey };
      });
    }
    return openTabs;
  },

  forceClose: (key) =>
    set((state) => {
      const tabs = state.tabs.filter((tab) => tab.key !== key);
      const activeKey =
        state.activeKey === key
          ? tabs.length > 0
            ? tabs[tabs.length - 1].key
            : null
          : state.activeKey;
      return { tabs, activeKey };
    }),

  restoreTabs: (stored, active) => {
    const seen = new Set<string>();
    const tabs: StudioTab[] = [];
    for (const entry of stored) {
      if (!entry || !VALID_TAB_KINDS.has(entry.kind)) continue;
      const ref = typeof entry.ref === "number" || typeof entry.ref === "string" ? entry.ref : 0;
      const key = `${entry.kind}:${ref}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tabs.push({
        key,
        kind: entry.kind,
        ref,
        title: typeof entry.title === "string" && entry.title ? entry.title : entry.kind,
        dirty: false,
        pinned: entry.pinned === true && tabs.filter((tab) => tab.pinned).length < MAX_PINNED_TABS,
      });
    }
    if (!tabs.some((tab) => tab.kind === "dashboard")) {
      tabs.unshift({ key: "dashboard:0", kind: "dashboard", title: "Dashboard", ref: 0, dirty: false });
    }
    set({
      tabs: pinnedFirst(tabs),
      activeKey: active && tabs.some((tab) => tab.key === active) ? active : tabs[tabs.length - 1].key,
      hydrated: true,
    });
  },

  markHydrated: () => set({ hydrated: true }),

  setPersistEnabled: (enabled) => set({ persistEnabled: enabled }),

  reorderTab: (key, targetKey, after) =>
    set((state) => ({ tabs: pinnedFirst(moveTab(state.tabs, key, targetKey, after)) })),

  setPinned: (key, pinned) =>
    set((state) => {
      if (pinned && state.tabs.filter((tab) => tab.pinned).length >= MAX_PINNED_TABS) return state;
      return { tabs: pinnedFirst(state.tabs.map((tab) => (tab.key === key ? { ...tab, pinned } : tab))) };
    }),
}));

// Persist open tabs to the user profile (debounced). Restoring is
// driven by the workspace once after login; saves only run for a
// logged-in user with the profile switch on and hydration done.
let saveTimer: ReturnType<typeof setTimeout> | null = null;
useTabsStore.subscribe((state) => {
  if (!state.persistEnabled || !state.hydrated) return;
  const { user, csrfToken } = useAuthStore.getState();
  if (!user || !csrfToken) return;
  if (saveTimer) clearTimeout(saveTimer);
  const snapshot = state.tabs
    .filter((tab) => tab.kind !== "dashboard" || tab.pinned)
    .map((tab) => ({ kind: tab.kind, ref: tab.ref, title: tab.title, pinned: tab.pinned || undefined }));
  const active = state.activeKey;
  saveTimer = setTimeout(() => {
    void apiFetch("/auth/me/tabs", {
      method: "PUT",
      body: JSON.stringify({ tabs: snapshot, active, persist_tabs: true }),
    }, csrfToken).catch(() => undefined);
  }, 400);
});
