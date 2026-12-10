// Global quick search API (documents, assets, objects).
import { apiJson } from "./client";

export type SearchKind = "document" | "asset" | "object";

export interface QuickSearchHit {
  kind: SearchKind;
  id: number;
  path: string;
  title?: string;
  published: boolean;
}

export interface SelectorSearchHit extends QuickSearchHit {
  type: string;
  class_key?: string;
  class_name?: string;
}

export function searchSelector(term: string, kind: SearchKind, types: string[], classes: string[], limit = 50): Promise<SelectorSearchHit[]> {
  const query = new URLSearchParams({ q: term, kind, limit: String(limit) });
  types.forEach((type) => query.append("type", type));
  classes.forEach((name) => query.append("class", name));
  return apiJson<SelectorSearchHit[]>(`/search/selector?${query.toString()}`);
}

export function quickSearch(term: string, limit = 10): Promise<QuickSearchHit[]> {
  const query = new URLSearchParams({ q: term, limit: String(limit) });
  return apiJson<QuickSearchHit[]>(`/search/quick?${query.toString()}`);
}
