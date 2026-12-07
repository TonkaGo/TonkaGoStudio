import { apiJson } from "./client";

export interface TranslationRow {
  key: string;
  language: string;
  text: string;
}

export async function listTranslations(language?: string): Promise<TranslationRow[]> {
  const query = language ? `?language=${encodeURIComponent(language)}` : "";
  return apiJson<TranslationRow[]>(`/translations${query}`);
}
