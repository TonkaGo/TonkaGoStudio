// Column layout of a grid per user profile: which columns show, in which
// order. The layouts live on the server (profile), are loaded once and
// kept in a small store; a grid without a saved layout uses its defaults.
import { create } from "zustand";

import { listGridPrefs, resetGridPref, saveGridPref } from "../../api/gridPrefs";

export interface ColumnDef {
  key: string;
  label: string;
  /** Cannot be hidden (the identifying column). */
  required?: boolean;
  /** Visible without a saved layout. */
  byDefault?: boolean;
}

/**
 * Ordered keys to show: the saved layout (unknown keys dropped), else
 * the defaults; required columns are always present, placed by their
 * position among all columns.
 */
export function resolveColumnKeys(defs: ColumnDef[], saved?: string[] | null): string[] {
  const all = defs.map((def) => def.key);
  const known = new Set(all);
  const base = saved && saved.length > 0 ? saved.filter((key) => known.has(key)) : defs.filter((def) => def.byDefault).map((def) => def.key);
  const keys = Array.from(new Set(base));
  for (const def of defs) {
    if (!def.required || keys.includes(def.key)) continue;
    const at = all.indexOf(def.key);
    const before = keys.findIndex((key) => all.indexOf(key) > at);
    keys.splice(before === -1 ? keys.length : before, 0, def.key);
  }
  return keys;
}

export function folderGridKey(kind: "document" | "asset" | "object", folderId: number, classId?: number): string {
  return `folder.${kind}.${folderId}${classId ? `.c${classId}` : ""}`;
}

interface GridProfileState {
  owner?: number;

  loaded: boolean;
  layouts: Record<string, string[]>;
  load: (owner: number) => Promise<void>;
  save: (csrfToken: string, gridKey: string, columns: string[]) => Promise<void>;
  reset: (csrfToken: string, gridKey: string) => Promise<void>;
}

let loading: Promise<void> | null = null;

export const useGridProfileStore = create<GridProfileState>((set, get) => ({
  loaded: false,
  layouts: {},
  load: (owner) => {
    if (get().owner !== owner) {
      loading = null;
      set({ owner, loaded: false, layouts: {} });
    }
    if (get().loaded) return Promise.resolve();
    loading ??= listGridPrefs()
      .then((layouts) => {
        if (get().owner === owner) set({ layouts, loaded: true });
      })
      .catch(() => {
        if (get().owner === owner) set({ loaded: true });
      })
      .finally(() => {
        if (get().owner === owner) loading = null;
      });
    return loading;
  },
  save: async (csrfToken, gridKey, columns) => {
    const owner = get().owner;
    const stored = await saveGridPref(csrfToken, gridKey, columns);
    if (get().owner === owner) set((state) => ({ layouts: { ...state.layouts, [gridKey]: stored } }));
  },
  reset: async (csrfToken, gridKey) => {
    const owner = get().owner;
    await resetGridPref(csrfToken, gridKey);
    if (get().owner !== owner) return;
    set((state) => {
      const layouts = { ...state.layouts };
      delete layouts[gridKey];
      return { layouts };
    });
  },
}));
