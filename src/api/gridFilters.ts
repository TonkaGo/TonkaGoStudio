// Saved grid filters of the signed-in user and bulk edits of the grids.
import { apiFetch, apiJson } from "./client";

export type FilterGrid = "object" | "asset" | "document";

export interface SavedGridFilter {
  id: number;
  grid: FilterGrid;
  name: string;
  filter: unknown;
}

export interface GridCondition {
  field: string;
  op: string;
  value?: string;
  language?: string;
}

export async function listGridFilters(): Promise<SavedGridFilter[]> {
  return (await apiJson<{ filters: SavedGridFilter[] }>("/auth/me/grid-filters")).filters ?? [];
}

export function saveGridFilter(csrfToken: string, grid: FilterGrid, name: string, filter: unknown): Promise<SavedGridFilter> {
  return apiJson<SavedGridFilter>("/auth/me/grid-filters", { method: "POST", body: JSON.stringify({ grid, name, filter }) }, csrfToken);
}

export async function deleteGridFilter(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/auth/me/grid-filters/${id}`, { method: "DELETE" }, csrfToken);
}

export interface BulkChange {
  action: "set" | "publish" | "unpublish" | "add_tag" | "remove_tag";
  field?: string;
  language?: string;
  value?: unknown;
  tag_id?: number;
}

export interface BulkResult {
  done: number;
  failures: { id: number; message: string }[];
}

export function bulkEdit(csrfToken: string, grid: FilterGrid, ids: number[], change: BulkChange): Promise<BulkResult> {
  return apiJson<BulkResult>(`/${grid}s/bulk`, { method: "POST", body: JSON.stringify({ ids, ...change }) }, csrfToken);
}
