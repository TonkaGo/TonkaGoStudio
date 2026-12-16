import { apiJson } from "./client";

export interface SchemaBundleExportRequest {
  classes: string[];
  fieldcollections: string[];
  selectoptions: string[];
  quantityvalues: boolean;
}

export interface SchemaBundle {
  kind: string;
  version: number;
  classes: Array<{ key: string; name: string; group_name: string; icon: string | null; definition: unknown }>;
  fieldcollections: Array<{ key: string; title: string; group_name: string; icon: string; fields: unknown }>;
  selectoptions: Array<{ key: string; title: string; group_name: string; admin_only: boolean; options: unknown; source_class_key: string; source_field: string; source_filter: unknown }>;
  quantityvalues: Array<{ id: string; abbreviation: string; name: string; base_unit: string; factor: number; offset: number; converter: string }>;
  missing?: Record<string, string[]>;
}

export async function exportSchemaBundle(
  csrfToken: string,
  request: SchemaBundleExportRequest,
): Promise<Blob> {
  const response = await fetch(`/admin/api/v1/schema/export`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || String(response.status));
  }
  return response.blob();
}

export async function importSchemaBundle(
  csrfToken: string,
  bundle: SchemaBundle,
  confirmDataLoss: boolean,
): Promise<{ imported: Record<string, number>; error?: string }> {
  return apiJson<{ imported: Record<string, number>; error?: string }>(
    "/schema/import",
    { method: "POST", body: JSON.stringify({ ...bundle, confirm_data_loss: confirmDataLoss }) },
    csrfToken,
  );
}
