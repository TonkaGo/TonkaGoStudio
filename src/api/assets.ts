// Asset endpoints for the studio.

import { t } from "../studio/i18n";
import { apiFetch, apiJson } from "./client";

export interface Asset {
  id: number;
  parent_id: number | null;
  filename: string;
  path: string;
  type: string;
  mime_type: string;
  size_bytes: number;
  checksum: string;
  width: number | null;
  height: number | null;
  locked: boolean;
  // Free drag & drop position among siblings (folders stay grouped
  // first by default; drag writing sort_index overrides within the
  // folder/file groups).
  sort_index?: number;
  // child_count comes with the tree list endpoints (0 for single Get).
  child_count?: number;
  metadata: Record<string, unknown> | null;
  updated_at: string;
}

export interface AssetVersionRow {
  version: number;
  kind: string;
  checksum: string;
  size_bytes: number;
  created_at: string;
}

// assetUploadURL is the multipart upload endpoint; the studio uses fetch
// with FormData so the progress comes from the browser.
export function assetUploadURL(): string {
  return apiAssetBase() + "/assets/upload";
}

function apiAssetBase(): string {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return `${base ?? ""}/admin/api/v1`;
}

export async function listRootAssets(): Promise<Asset[]> {
  return apiJson<Asset[]>("/assets");
}

export interface AssetGridResult {
  items: Asset[];
  page: number;
  per_page: number;
  total: number;
  pages: number;
}

// assetGrid lists all assets (recursively) with search, type filter,
// order and pagination for the asset grid tab.
export async function assetGrid(params: {
  q?: string;
  type?: string;
  sort?: string;
  dir?: string;
  page?: number;
  per_page?: number;
}): Promise<AssetGridResult> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.type) search.set("type", params.type);
  if (params.sort) search.set("sort", params.sort);
  if (params.dir) search.set("dir", params.dir);
  if (params.page) search.set("page", String(params.page));
  if (params.per_page) search.set("per_page", String(params.per_page));
  return apiJson<AssetGridResult>(`/assets/grid?${search.toString()}`);
}

export async function listAssetChildren(parentId: number): Promise<Asset[]> {
  return apiJson<Asset[]>(`/assets?parent_id=${parentId}`);
}

export async function createAssetFolder(csrfToken: string, filename: string, parentId?: number | null): Promise<Asset> {
  return apiJson<Asset>("/assets", {
    method: "POST",
    body: JSON.stringify({ kind: "folder", filename, parent_id: parentId ?? null }),
  }, csrfToken);
}

export async function ensureAssetFolderPath(csrfToken: string, path: string): Promise<Asset> {
  const segments = path.replace(/\\/g, "/").split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) {
    throw new Error(t("assets.invalid_folder_path"));
  }

  let parentId: number | null = null;
  let current: Asset | null = null;
  for (const segment of segments) {
    const siblings: Asset[] = parentId === null ? await listRootAssets() : await listAssetChildren(parentId);
    const existing: Asset | undefined = siblings.find((asset: Asset) => asset.type === "folder" && asset.filename === segment);
    current = existing ?? null;
    if (!current) current = await createAssetFolder(csrfToken, segment, parentId);
    if (current.type !== "folder") throw new Error(t("assets.path_not_folder", { segment: segment }));
    parentId = current.id;
  }
  if (!current) throw new Error(t("assets.folder_unresolved"));
  return current;
}

export async function getAsset(id: number): Promise<Asset> {
  return apiJson<Asset>(`/assets/${id}`);
}

// Client-side cap mirroring the backend MaxBytesReader limit in
// internal/admin/assets_api.go (64 MiB); oversized files are rejected
// before the request so it cannot time out or be cut off.
export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;

// uploadAsset posts a multipart upload and returns the created asset.
// With onProgress it reports the sent fraction (0..1) via XHR upload
// events so the studio can show a real per-file progress bar; without
// it the request goes through the shared fetch client.
export async function uploadAsset(
  csrfToken: string,
  parentId: number | null,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<Asset> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `Datei zu groß (${(file.size / (1024 * 1024)).toFixed(1)} MB, max. ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB)`,
    );
  }
  const form = new FormData();
  if (parentId !== null) {
    form.append("parent_id", String(parentId));
  }
  form.append("file", file);
  if (!onProgress) {
    const response = await apiFetch("/assets/upload", {
      method: "POST",
      body: form,
    }, csrfToken);
    return (await response.json()) as Asset;
  }
  return new Promise<Asset>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${apiAssetBase()}/assets/upload`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    if (csrfToken) {
      xhr.setRequestHeader("X-CSRF-Token", csrfToken);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as Asset);
        } catch {
          reject(new Error("Ungültige Antwort vom Server."));
        }
        return;
      }
      if (xhr.status === 401) {
        window.dispatchEvent(new CustomEvent("tonkago:unauthorized"));
      }
      let message = xhr.statusText || "Upload fehlgeschlagen";
      try {
        const envelope = JSON.parse(xhr.responseText) as { error?: { message?: string } };
        if (envelope.error?.message) message = envelope.error.message;
      } catch {
        // Keep the status text when the body is no error envelope.
      }
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error("Upload fehlgeschlagen (Netzwerkfehler?)"));
    xhr.send(form);
  });
}

export function assetContentURL(id: number): string {
  return `${apiAssetBase()}/assets/${id}/content`;
}

export async function listAssetVersions(id: number): Promise<AssetVersionRow[]> {
  return apiJson<AssetVersionRow[]>(`/assets/${id}/versions`);
}

// assetVersionContentURL serves one version's binary (history
// preview thumbnail / inline view).
export function assetVersionContentURL(id: number, version: number): string {
  return `${apiAssetBase()}/assets/${id}/versions/${version}/content`;
}

// restoreAssetVersion writes one old version back as a new
// current version (needs CSRF; the restore is itself undoable).
export async function restoreAssetVersion(csrfToken: string, id: number, version: number): Promise<void> {
  await apiFetch(`/assets/${id}/versions/${version}/restore`, { method: "POST" }, csrfToken);
}

export interface AssetMetadata {
  alt?: Record<string, string>;
  title?: string;
  copyright?: string;
  focus_x?: number;
  focus_y?: number;
  seo_description?: string;
}

export async function updateAssetMetadata(csrfToken: string, id: number, metadata: AssetMetadata): Promise<Asset> {
  return apiJson<Asset>(`/assets/${id}/metadata`, {
    method: "PUT",
    body: JSON.stringify({ metadata }),
  }, csrfToken);
}

export async function deleteAsset(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/assets/${id}`, { method: "DELETE" }, csrfToken);
}

// reorderAssets writes the sibling order of one folder's children
// (drag & drop sorting; the stored order drives gallery sequences).
export async function reorderAssets(csrfToken: string, parentId: number | null, ids: number[]): Promise<void> {
  await apiFetch("/assets/reorder", {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId, ids }),
  }, csrfToken);
}

export async function moveAsset(csrfToken: string, id: number, parentId: number | null): Promise<void> {
  await apiFetch(`/assets/${id}/move`, {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId }),
  }, csrfToken);
}

// copyAsset deep-copies the asset (with its subtree) under the given
// parent and returns the new node's id and path.
export async function copyAsset(
  csrfToken: string,
  id: number,
  parentId: number | null,
): Promise<{ id: number; path: string }> {
  return apiJson<{ id: number; path: string }>(
    `/assets/${id}/copy`,
    { method: "POST", body: JSON.stringify({ parent_id: parentId }) },
    csrfToken,
  );
}

export async function renameAsset(csrfToken: string, id: number, filename: string): Promise<void> {
  await apiFetch(`/assets/${id}/rename`, {
    method: "POST",
    body: JSON.stringify({ filename }),
  }, csrfToken);
}

export async function setAssetLocked(csrfToken: string, id: number, locked: boolean): Promise<void> {
  await apiFetch(`/assets/${id}/lock`, {
    method: "POST",
    body: JSON.stringify({ locked }),
  }, csrfToken);
}
