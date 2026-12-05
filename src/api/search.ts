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

export function quickSearch(term: string, limit = 10): Promise<QuickSearchHit[]> {
  const query = new URLSearchParams({ q: term, limit: String(limit) });
  return apiJson<QuickSearchHit[]>(`/search/quick?${query.toString()}`);
}
