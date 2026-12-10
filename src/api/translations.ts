import { apiJson } from "./client";

export interface TranslationRow {
  domain?: string;
  key: string;
  language: string;
  text: string;
}

export async function listTranslations(language?: string, domain?: string): Promise<TranslationRow[]> {
  const params = new URLSearchParams();
  if (language) params.set("language", language);
  if (domain) params.set("domain", domain);
  const query = params.size ? `?${params}` : "";
  return apiJson<TranslationRow[]>(`/translations${query}`);
}

export async function listTranslationDomains(): Promise<string[]> {
  return apiJson<string[]>("/translations?domains=true");
}
