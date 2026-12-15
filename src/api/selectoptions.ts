// Select options API (editor-style Select Options): named
// value/label lists referenced by select/multiselect class
// fields via options_provider.
import { apiFetch, apiJson } from "./client";

export interface SelectOptionEntry {
  value: string;
  label: string;
}

export interface SelectOptionSourceFilter {
  field?: string;
  contains?: string;
}

export interface SelectOptionList {
  key: string;
  title: string;
  group_name: string;
  admin_only: boolean;
  options: SelectOptionEntry[];
  source_class_key: string;
  source_field: string;
  source_filter: SelectOptionSourceFilter;
  updated_at: string;
}

export interface SelectOptionUsage {
  class_key: string;
  class_name: string;
  class_id: number;
  field_name: string;
  field_type: string;
  collection?: string;
}

export function listSelectOptions(): Promise<SelectOptionList[]> {
  return apiJson<SelectOptionList[]>("/select-options");
}

export function createSelectOption(
  csrfToken: string,
  input: { key: string; title: string; group_name?: string; admin_only?: boolean; options: SelectOptionEntry[]; source_class_key?: string; source_field?: string; source_filter?: SelectOptionSourceFilter },
): Promise<SelectOptionList> {
  return apiJson<SelectOptionList>("/select-options", {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function updateSelectOption(
  csrfToken: string,
  key: string,
  input: { title: string; group_name?: string; admin_only?: boolean; options: SelectOptionEntry[]; source_class_key?: string; source_field?: string; source_filter?: SelectOptionSourceFilter },
): Promise<SelectOptionList> {
  return apiJson<SelectOptionList>(`/select-options/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, csrfToken);
}

export async function deleteSelectOption(csrfToken: string, key: string): Promise<void> {
  await apiFetch(`/select-options/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken);
}

export function listSelectOptionUsage(key: string): Promise<SelectOptionUsage[]> {
  return apiJson<SelectOptionUsage[]>(`/select-options/${encodeURIComponent(key)}/usage`);
}

export function resolvedSelectOptions(key: string): Promise<SelectOptionEntry[]> {
  return apiJson<{ options: SelectOptionEntry[] }>(`/select-options/${encodeURIComponent(key)}/resolved`)
    .then((body) => body.options);
}
