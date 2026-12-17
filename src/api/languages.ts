// Languages endpoints for the studio (Verwaltungsbereich and the object
// language switcher).

import { apiFetch, apiJson } from "./client";

export interface Language {
  code: string;
  name: string;
  is_default: boolean;
  active: boolean;
  fallbacks: string[];
  is_mandatory: boolean;
}

export async function listLanguages(): Promise<Language[]> {
  return apiJson<Language[]>("/languages");
}

export async function createLanguage(
  csrfToken: string,
  input: { code: string; name: string; is_default: boolean; active: boolean; fallbacks?: string[]; is_mandatory?: boolean },
): Promise<Language> {
  return apiJson<Language>("/languages", { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export async function updateLanguage(
  csrfToken: string,
  code: string,
  input: { name: string; is_default: boolean; active: boolean; fallbacks?: string[]; is_mandatory?: boolean },
): Promise<Language> {
  return apiJson<Language>(`/languages/${encodeURIComponent(code)}`, { method: "PUT", body: JSON.stringify(input) }, csrfToken);
}

export async function deleteLanguage(csrfToken: string, code: string): Promise<void> {
  await apiFetch(`/languages/${encodeURIComponent(code)}`, { method: "DELETE" }, csrfToken);
}
