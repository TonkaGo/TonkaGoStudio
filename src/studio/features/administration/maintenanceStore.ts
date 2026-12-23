// The lock of the websites (maintenance mode): the settings card edits it,
// the banner reminds everyone in the studio that visitors are locked out.
import { create } from "zustand";

import { apiFetch, apiJson } from "../../../api/client";

export interface MaintenanceText {
  title: string;
  text: string;
}

export interface MaintenanceRow {
  /** 0 stands for all websites. */
  site_id: number;
  name: string;
  enabled: boolean;
  until: string | null;
  texts: Record<string, MaintenanceText>;
  editable: boolean;
}

interface MaintenanceState {
  rows: MaintenanceRow[];
  load: () => Promise<void>;
}

export const useMaintenanceStore = create<MaintenanceState>((set) => ({
  rows: [],
  load: async () => set({ rows: await apiJson<MaintenanceRow[]>("/maintenance") }),
}));

export function changedRows(saved: MaintenanceRow[], draft: MaintenanceRow[]): MaintenanceRow[] {
  return draft.filter((row) => {
    const before = saved.find((candidate) => candidate.site_id === row.site_id);
    return JSON.stringify(before) !== JSON.stringify(row);
  });
}

export async function saveMaintenance(row: MaintenanceRow, csrfToken: string): Promise<void> {
  const { site_id, enabled, until, texts } = row;
  await apiFetch("/maintenance", { method: "PUT", body: JSON.stringify({ site_id, enabled, until, texts }) }, csrfToken);
}

/** The scope the card opens with: a locked one first, then the widest one. */
export function initialScope(rows: MaintenanceRow[]): number {
  const editable = rows.filter((row) => row.editable);
  return (editable.find((row) => row.enabled) ?? editable[0])?.site_id ?? 0;
}
