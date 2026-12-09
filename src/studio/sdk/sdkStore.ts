// Native studio module registries (ARCHITECTURE.md §Erweiterbarkeit,
// D4): bundles deliver a JS module next to their admin pages; its init
// function registers nav entries, workspace tabs, tree context-menu
// items and field widgets through the studio SDK. The store keeps the
// registrations so React components subscribe to them like any other
// studio state.
import { create } from "zustand";

// NodeView is the structural subset of a tree node a context-menu
// action receives.
export interface ModuleNodeView {
  id: number;
  key: string;
  path: string;
  type: string;
}

export interface ModuleTabSpec {
  // kind is the registry key; workspace tabs use kind "module" with
  // ref = this key.
  kind: string;
  title: string;
  // render receives the SDK and the tab ref and returns a vdom node
  // built with sdk.h (the host React instance).
  render: (sdk: unknown, ref: string) => unknown;
}

export interface ModuleNavSpec {
  key: string;
  label: string;
  icon?: string;
  // Show this entry as a direct button in the Studio icon rail.
  sidebar?: boolean;
  // module is the registered tab kind the entry opens.
  module: string;
  // Hide this bundle's iframe navigation while this entry is registered.
  replacesPlugin?: string;
  // parent groups the entry under the extensions section (same value
  // as the manifest navigation parent).
  parent?: string;
}

export interface ModuleMenuSpec {
  kind: "document" | "asset" | "object";
  label: string;
  // action receives the node the menu was opened on.
  action: (node: ModuleNodeView) => void;
}

// ModuleFieldWidget renders a native editor for one object field kind;
// it returns a vdom node built with sdk.h. The value is the raw string
// form (same contract as the generic widgets).
export interface ModuleFieldWidget {
  (field: unknown, value: string, onChange: (value: string) => void): unknown;
}

interface SdkState {
  tabs: Record<string, ModuleTabSpec>;
  nav: ModuleNavSpec[];
  menus: ModuleMenuSpec[];
  widgets: Record<string, ModuleFieldWidget>;
  registerTab: (spec: ModuleTabSpec) => void;
  registerNav: (spec: ModuleNavSpec) => void;
  registerContextMenu: (spec: ModuleMenuSpec) => void;
  registerFieldWidget: (kind: string, widget: ModuleFieldWidget) => void;
  // reset clears every registry before a module reload.
  reset: () => void;
}

export const useSdkStore = create<SdkState>((set) => ({
  tabs: {},
  nav: [],
  menus: [],
  widgets: {},

  registerTab: (spec) => {
    if (!spec.kind || !spec.title || typeof spec.render !== "function") {
      return;
    }
    set((state) => ({ tabs: { ...state.tabs, [spec.kind]: spec } }));
  },

  registerNav: (spec) => {
    if (!spec.key || !spec.label || !spec.module) {
      return;
    }
    set((state) => ({
      nav: [...state.nav.filter((entry) => entry.key !== spec.key), spec],
    }));
  },

  registerContextMenu: (spec) => {
    if (!spec.label || typeof spec.action !== "function") {
      return;
    }
    if (spec.kind !== "document" && spec.kind !== "asset" && spec.kind !== "object") {
      return;
    }
    set((state) => ({ menus: [...state.menus, spec] }));
  },

  registerFieldWidget: (kind, widget) => {
    if (!kind || typeof widget !== "function") {
      return;
    }
    set((state) => ({ widgets: { ...state.widgets, [kind]: widget } }));
  },

  reset: () => set({ tabs: {}, nav: [], menus: [], widgets: {} }),
}));
