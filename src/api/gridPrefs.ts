// Per-user table layouts (visible columns in order), stored in the profile.
import { apiFetch, apiJson } from "./client";

export async function listGridPrefs(): Promise<Record<string, string[]>> {
  const result = await apiJson<{ grids: Record<string, string[]> }>("/auth/me/grids");
  return result.grids ?? {};
}

export async function saveGridPref(csrfToken: string, gridKey: string, columns: string[]): Promise<string[]> {
  const result = await apiJson<{ columns: string[] }>(
    `/auth/me/grids/${encodeURIComponent(gridKey)}`,
    { method: "PUT", body: JSON.stringify({ columns }) },
    csrfToken,
  );
  return result.columns;
}

export async function resetGridPref(csrfToken: string, gridKey: string): Promise<void> {
  await apiFetch(`/auth/me/grids/${encodeURIComponent(gridKey)}`, { method: "DELETE" }, csrfToken);
}
