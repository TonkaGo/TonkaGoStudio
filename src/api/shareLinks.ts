// Time-limited links that open a page preview or a file without an account.
import { apiFetch, apiJson } from "./client";

export type ShareKind = "document" | "asset";

export interface ShareLink {
  id: number;
  label: string;
  has_password: boolean;
  created_by: string;
  created_at: string;
  expires_at: string;
  uses: number;
  last_used_at: string | null;
}

/** The answer to creating a link: only it contains the address. */
export interface CreatedShareLink extends ShareLink {
  path: string;
}

const base = (kind: ShareKind, id: number) => `/${kind === "asset" ? "assets" : "documents"}/${id}/share-links`;

export async function listShareLinks(kind: ShareKind, id: number): Promise<ShareLink[]> {
  return (await apiJson<{ items: ShareLink[] }>(base(kind, id))).items ?? [];
}

export function createShareLink(csrfToken: string, kind: ShareKind, id: number, input: { label: string; password: string; expires_at: string }): Promise<CreatedShareLink> {
  return apiJson<CreatedShareLink>(base(kind, id), { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export async function deleteShareLink(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/share-links/${id}`, { method: "DELETE" }, csrfToken);
}
