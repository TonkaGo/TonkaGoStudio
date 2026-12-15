// Field collection API (editor-style Feldsammlungen): reusable named
// field sets referenced by 'fieldcollection' class fields.
import { apiFetch, apiJson } from "./client";
import type { ClassField, ClassLayoutNode } from "./types";

export type FieldCollectionField = ClassField;

export interface FieldCollectionDefinition {
  fields: FieldCollectionField[];
  layout?: ClassLayoutNode[];
}

export interface FieldCollection {
  key: string;
  title: string;
  group_name?: string;
  icon?: string;
  fields: FieldCollectionDefinition;
  updated_at: string;
}

export function listFieldCollections(): Promise<FieldCollection[]> {
  return apiJson<FieldCollection[]>("/fieldcollections");
}

export function createFieldCollection(
  csrfToken: string,
  input: { key: string; title: string; group_name?: string; icon?: string; fields: FieldCollectionDefinition },
): Promise<FieldCollection> {
  return apiJson<FieldCollection>("/fieldcollections", {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function updateFieldCollection(
  csrfToken: string,
  key: string,
  input: { title: string; group_name?: string; icon?: string; fields: FieldCollectionDefinition },
): Promise<FieldCollection> {
  return apiJson<FieldCollection>(`/fieldcollections/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, csrfToken);
}

export async function deleteFieldCollection(csrfToken: string, key: string): Promise<void> {
  await apiFetch(`/fieldcollections/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken);
}
