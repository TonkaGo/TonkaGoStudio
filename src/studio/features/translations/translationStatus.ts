import { apiFetch, apiJson } from "../../../api/client";

export type TranslationState = "missing" | "unchecked" | "outdated" | "current";

export interface TranslationStatusRow {
  source_id: number;
  source_path: string;
  source_language: string;
  source_hash: string;
  source_changed_at: string;
  type: string;
  language: string;
  status: TranslationState;
  /** 0 for a missing translation. */
  document_id: number;
  path: string;
  published: boolean;
  checked_at: string | null;
  checked_by: string;
}

export interface TranslationStatusList {
  rows: TranslationStatusRow[];
  truncated: boolean;
  counts: Record<TranslationState, number>;
  languages: string[];
}

export const TRANSLATION_STATES: TranslationState[] = ["missing", "outdated", "unchecked", "current"];

export const translationPill: Record<TranslationState, string> = {
  missing: "is-danger", outdated: "is-warning", unchecked: "", current: "is-success",
};

export function listTranslationStatus(filter: { status?: string; language?: string; documentId?: number }): Promise<TranslationStatusList> {
  const params = new URLSearchParams();
  if (filter.status) params.set("status", filter.status);
  if (filter.language) params.set("language", filter.language);
  if (filter.documentId) params.set("document_id", String(filter.documentId));
  return apiJson<TranslationStatusList>(`/translation-status?${params}`);
}

/** confirmTranslation sends the source state that the user has seen. */
export async function confirmTranslation(csrfToken: string, row: TranslationStatusRow): Promise<void> {
  await apiFetch(`/documents/${row.document_id}/translation-check`, {
    method: "POST",
    body: JSON.stringify({ source_hash: row.source_hash }),
  }, csrfToken);
}
