import { apiFetch, apiJson } from "./client";

export interface Redirect {
  id: number;
  site_id: number | null;
  source: string;
  target: string;
  status_code: number;
  source_type: "path" | "uri" | "auto";
  target_site_id: number | null;
  priority: number;
  is_regex: boolean;
  passthrough: boolean;
  active: boolean;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export type RedirectInput = Omit<Redirect, "id" | "created_at" | "updated_at">;

export function listRedirects(): Promise<Redirect[]> {
  return apiJson<{ redirects: Redirect[] }>("/redirects").then((data) => data.redirects);
}

export function createRedirect(csrfToken: string, input: RedirectInput): Promise<Redirect> {
  return apiJson<Redirect>("/redirects", { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export function updateRedirect(csrfToken: string, id: number, input: RedirectInput): Promise<Redirect> {
  return apiJson<Redirect>(`/redirects/${id}`, { method: "PUT", body: JSON.stringify(input) }, csrfToken);
}

export async function deleteRedirect(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/redirects/${id}`, { method: "DELETE" }, csrfToken);
}

export async function cleanupRedirects(csrfToken: string): Promise<number> {
  const result = await apiJson<{ removed: number }>("/redirects/cleanup", { method: "POST" }, csrfToken);
  return result.removed;
}

export async function importRedirects(csrfToken: string, csv: string): Promise<{ imported: number; skipped: number }> {
  return apiJson("/redirects/import", { method: "POST", body: csv, headers: { "Content-Type": "text/csv" } }, csrfToken);
}
