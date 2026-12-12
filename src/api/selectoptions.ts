// Select options API (editor-style Select Options): named
// value/label lists referenced by select/multiselect class
// fields via options_provider.
import { apiFetch, apiJson } from "./client";

export interface SelectOptionEntry {
  value: string;
  label: string;
}

export interface SelectOptionList {
  key: string;
  title: string;
  options: SelectOptionEntry[];
  updated_at: string;
}

export function listSelectOptions(): Promise<SelectOptionList[]> {
  return apiJson<SelectOptionList[]>("/select-options");
}

export function createSelectOption(
  csrfToken: string,
  input: { key: string; title: string; options: SelectOptionEntry[] },
): Promise<SelectOptionList> {
  return apiJson<SelectOptionList>("/select-options", {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function updateSelectOption(
  csrfToken: string,
  key: string,
  input: { title: string; options: SelectOptionEntry[] },
): Promise<SelectOptionList> {
  return apiJson<SelectOptionList>(`/select-options/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, csrfToken);
}

export async function deleteSelectOption(csrfToken: string, key: string): Promise<void> {
  await apiFetch(`/select-options/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken);
}
