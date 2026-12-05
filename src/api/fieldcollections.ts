// Field collection API (ReferenceCMS-style Feldsammlungen): reusable named
// field sets referenced by 'fieldcollection' class fields.
import { apiFetch, apiJson } from "./client";

export interface FieldCollectionField {
  name: string;
  type: string;
  required?: boolean;
  localized?: boolean;
  options?: string[];
  allowed_classes?: string[];
}

export interface FieldCollection {
  key: string;
  title: string;
  fields: { fields: FieldCollectionField[] };
  updated_at: string;
}

export function listFieldCollections(): Promise<FieldCollection[]> {
  return apiJson<FieldCollection[]>("/fieldcollections");
}

export function createFieldCollection(
  csrfToken: string,
  input: { key: string; title: string; fields: { fields: FieldCollectionField[] } },
): Promise<FieldCollection> {
  return apiJson<FieldCollection>("/fieldcollections", {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function updateFieldCollection(
  csrfToken: string,
  key: string,
  input: { title: string; fields: { fields: FieldCollectionField[] } },
): Promise<FieldCollection> {
  return apiJson<FieldCollection>(`/fieldcollections/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, csrfToken);
}

export async function deleteFieldCollection(csrfToken: string, key: string): Promise<void> {
  await apiFetch(`/fieldcollections/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken);
}
