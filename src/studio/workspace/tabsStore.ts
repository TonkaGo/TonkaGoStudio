// Open tabs and unsaved-changes state of the TonkaGo-Studio workspace.
// Tabs are keyed by `${kind}:${id}` so reopening focuses the same tab; a
// dirty flag blocks closing until the user confirms.
import { create } from "zustand";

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
  | "settings"
  | "cronjobs"
  | "translations"
  | "asset"
  | "document"
  | "asset-grid"
  | "object-grid"
  | "thumbnails"
  | "video-thumbnails"
  | "recyclebin"
  | "plugin"
  | "module";

export interface StudioTab {
  key: string;
  kind: TabKind;
  title: string;
  ref: number | string; // object or class id; 0 for dashboard; language code
  dirty: boolean;
  // Optional panel the tab should show (e.g. a document tab opening
  // directly on its dependencies) — consumed on mount, then cleared.
  panel?: string;
}

interface TabsState {
  tabs: StudioTab[];
  activeKey: string | null;
  openTab: (tab: Omit<StudioTab, "dirty" | "key">) => void;
  setPanel: (key: string, panel: string | undefined) => void;
  setActive: (key: string) => void;
  setDirty: (key: string, dirty: boolean) => void;
  closeTab: (key: string) => boolean; // false when blocked by unsaved changes
  // Closes every given clean tab and keeps dirty ones open; returns the
  // keys that stay open because they have unsaved changes.
  closeTabs: (keys: string[]) => string[];
  forceClose: (key: string) => void;
}

export const useTabsStore = create<TabsState>((set, get) => ({
  tabs: [{ key: "dashboard:0", kind: "dashboard", title: "Dashboard", ref: 0, dirty: false }],
  activeKey: "dashboard:0",

  openTab: (tab) => {
    const key = `${tab.kind}:${tab.ref}`;
    const existing = get().tabs.find((candidate) => candidate.key === key);
    if (existing) {
      set((state) => ({
        activeKey: key,
        tabs: state.tabs.map((candidate) =>
          candidate.key === key ? { ...candidate, title: tab.title, panel: tab.panel ?? candidate.panel } : candidate,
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
}));
