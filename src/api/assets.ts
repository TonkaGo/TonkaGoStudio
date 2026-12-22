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
  // Grid only: storage footprint (folders sum everything below them).
  usage?: AssetUsage;
  // Single asset and upload only: other files with the same content.
  duplicates?: AssetDuplicate[];
}

export interface AssetDuplicate {
  id: number;
  path: string;
}

export interface AssetUsage {
  linked?: boolean | null;
  size_bytes: number;
  version_count: number;
  // All versions, video renditions and thumbnail caches.
  storage_bytes: number;
}

export interface AssetVersionRow {
  version: number;
  kind: string;
  checksum: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
  user_id?: number | null;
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
  parent_id?: number;
  q?: string;
  type?: string;
  sort?: string;
  dir?: string;
  page?: number;
  per_page?: number;
  tag?: number;
  missing?: string;
  updated_from?: string;
  updated_to?: string;
  duplicates?: boolean;
  license?: string;
}): Promise<AssetGridResult> {
  const search = new URLSearchParams();
  if (params.parent_id != null) search.set("parent_id", String(params.parent_id));
  if (params.q) search.set("q", params.q);
  if (params.type) search.set("type", params.type);
  if (params.sort) search.set("sort", params.sort);
  if (params.dir) search.set("dir", params.dir);
  if (params.page) search.set("page", String(params.page));
  if (params.per_page) search.set("per_page", String(params.per_page));
  if (params.tag) search.set("tag", String(params.tag));
  if (params.missing) search.set("missing", params.missing);
  if (params.updated_from) search.set("updated_from", params.updated_from);
  if (params.updated_to) search.set("updated_to", params.updated_to);
  if (params.duplicates) search.set("duplicates", "true");
  if (params.license) search.set("license", params.license);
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
// internal/admin/assets_api.go (64 MiB) for the direct upload.
export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;

// Files above the direct limit go through the chunked endpoint
// (internal/admin/chunk_api.go, 10 GiB assembled cap) in CHUNK_SIZE
// slices; the finalized file runs through the same validation as a
// direct upload. Chunked uploads survive connection drops: the
// session id is kept in localStorage per file fingerprint, received
// chunks are probed from the server and skipped on the next try.
export const MAX_CHUNK_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;
const CHUNK_SIZE = 8 * 1024 * 1024;

function uploadAbortError(): Error {
  const error = new Error("Upload abgebrochen");
  error.name = "AbortError";
  return error;
}

// xhrUpload posts one multipart form via XHR (real progress events)
// and resolves with the response text. An AbortSignal cancels the
// request; the 401 handling mirrors the direct upload path.
function xhrUpload(
  url: string,
  form: FormData,
  csrfToken: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(uploadAbortError());
      return;
    }
    const xhr = new XMLHttpRequest();
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const onAbort = () => xhr.abort();
    xhr.open("POST", url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    if (csrfToken) {
      xhr.setRequestHeader("X-CSRF-Token", csrfToken);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.min(1, event.loaded / event.total));
        }
      };
    }
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText);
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
      const error = new Error(message) as Error & { status?: number };
      error.status = xhr.status;
      reject(error);
    };
    xhr.onerror = () => {
      cleanup();
      const error = new Error("Upload fehlgeschlagen (Netzwerkfehler?)") as Error & { status?: number };
      error.status = 0;
      reject(error);
    };
    xhr.onabort = () => {
      cleanup();
      reject(uploadAbortError());
    };
    xhr.send(form);
  });
}

function isRetryableUploadError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 0 || (typeof status === "number" && status >= 500);
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(uploadAbortError());
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(uploadAbortError());
    }, { once: true });
  });
}

async function chunkChecksum(blob: Blob): Promise<string> {
  if (!crypto?.subtle) {
    return "";
  }
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Resume bookkeeping: the session id per file fingerprint survives
// page reloads (localStorage), so an interrupted upload continues
// from the server's received chunks instead of starting over.
function resumeKey(file: File, replaceId?: number): string {
  const base = `tonkago:upload-resume:${file.name}|${file.size}|${file.lastModified}`;
  return replaceId ? `${base}|replace:${replaceId}` : base;
}

function storedChunkSession(file: File, replaceId?: number): string | null {
  try {
    const value = localStorage.getItem(resumeKey(file, replaceId));
    return value && /^[a-f0-9]{32}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

function storeChunkSession(file: File, session: string, replaceId?: number): void {
  try {
    localStorage.setItem(resumeKey(file, replaceId), session);
  } catch {
    // Storage unavailable: upload still works, just without resume.
  }
}

function clearStoredChunkSession(file: File, replaceId?: number): void {
  try {
    localStorage.removeItem(resumeKey(file, replaceId));
  } catch {
    // ignore
  }
}

async function probeReceivedChunks(csrfToken: string, session: string): Promise<Set<number>> {
  try {
    const response = await apiFetch(`/assets/chunks?session=${session}`, { method: "GET" }, csrfToken);
    const data = (await response.json()) as { received?: number[] };
    return new Set(data.received ?? []);
  } catch {
    return new Set();
  }
}

async function discardChunkSession(csrfToken: string, session: string): Promise<void> {
  try {
    await apiFetch(`/assets/chunks?session=${session}`, { method: "DELETE" }, csrfToken);
  } catch {
    // Best effort: the server sweeps stale sessions after 24h.
  }
}

// uploadChunkedAsset uploads one large file chunk by chunk and
// finalizes it. Network failures retry per chunk (backoff); when
// they persist, the session is kept so a later retry resumes from
// the received chunks. Aborts and validation failures discard the
// session so nothing is left behind.
async function uploadChunkedAsset(
  csrfToken: string,
  parentId: number | null,
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
  replaceId?: number,
): Promise<Asset> {
  const existing = storedChunkSession(file, replaceId);
  const session = existing ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  storeChunkSession(file, session, replaceId);
  const chunkCount = Math.ceil(file.size / CHUNK_SIZE);
  const received = existing ? await probeReceivedChunks(csrfToken, session) : new Set<number>();
  const chunkBytes = (index: number) => Math.min(CHUNK_SIZE, file.size - index * CHUNK_SIZE);
  if (onProgress && received.size > 0) {
    let sent = 0;
    received.forEach((index) => {
      if (index >= 0 && index < chunkCount) {
        sent += chunkBytes(index);
      }
    });
    onProgress(sent / file.size);
  }

  const sendWithRetry = async (makeForm: () => FormData, url: string, progress?: (fraction: number) => void): Promise<string> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await xhrUpload(url, makeForm(), csrfToken, progress, signal);
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === "AbortError") || attempt >= 3 || !isRetryableUploadError(err)) {
          throw err;
        }
        await sleepWithAbort(1000 * 2 ** attempt, signal);
      }
    }
  };

  try {
    for (let index = 0; index < chunkCount; index++) {
      if (signal?.aborted) {
        throw uploadAbortError();
      }
      if (received.has(index)) {
        continue;
      }
      const start = index * CHUNK_SIZE;
      const blob = file.slice(start, start + chunkBytes(index));
      const checksum = await chunkChecksum(blob);
      const text = await sendWithRetry(
        () => {
          const form = new FormData();
          form.append("file", blob, `chunk-${index}`);
          form.append("index", String(index));
          if (checksum) {
            form.append("checksum", checksum);
          }
          if (parentId !== null) {
            form.append("parent_id", String(parentId));
          }
          return form;
        },
        `${apiAssetBase()}/assets/chunks?session=${session}`,
        onProgress ? (fraction) => onProgress((start + fraction * chunkBytes(index)) / file.size) : undefined,
      );
      void text;
      if (onProgress) {
        onProgress(Math.min(1, (start + chunkBytes(index)) / file.size));
      }
    }
    const text = await sendWithRetry(
      () => {
        const form = new FormData();
        form.append("filename", file.name);
        form.append("size", String(file.size));
        if (replaceId) {
          form.append("replace_id", String(replaceId));
        } else if (parentId !== null) {
          form.append("parent_id", String(parentId));
        }
        return form;
      },
      `${apiAssetBase()}/assets/chunks?session=${session}&complete=1`,
    );
    clearStoredChunkSession(file, replaceId);
    return JSON.parse(text) as Asset;
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
      await discardChunkSession(csrfToken, session);
      clearStoredChunkSession(file, replaceId);
      throw uploadAbortError();
    }
    if (isRetryableUploadError(err)) {
      // Keep the session (and its localStorage pointer): the next
      // upload attempt of this file resumes from the server state.
      const resumeError = new Error("Verbindung verloren – der Upload kann beim erneuten Start fortgesetzt werden");
      resumeError.name = "UploadResumeError";
      throw resumeError;
    }
    await discardChunkSession(csrfToken, session);
    clearStoredChunkSession(file, replaceId);
    throw err;
  }
}

// uploadAsset posts a multipart upload and returns the created asset.
// With onProgress it reports the sent fraction (0..1) via XHR upload
// events so the studio can show a real per-file progress bar; without
// it small files go through the shared fetch client. Files above
// MAX_UPLOAD_BYTES are uploaded chunked (up to
// MAX_CHUNK_UPLOAD_BYTES). The optional AbortSignal cancels the
// in-flight request (and discards staged chunks).
export async function uploadAsset(
  csrfToken: string,
  parentId: number | null,
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Asset> {
  if (file.size > MAX_CHUNK_UPLOAD_BYTES) {
    throw new Error(
      `Datei zu groß (${(file.size / (1024 * 1024)).toFixed(1)} MB, max. ${MAX_CHUNK_UPLOAD_BYTES / (1024 * 1024)} MB)`,
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return uploadChunkedAsset(csrfToken, parentId, file, onProgress, signal);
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
      signal,
    }, csrfToken);
    return (await response.json()) as Asset;
  }
  const text = await xhrUpload(`${apiAssetBase()}/assets/upload`, form, csrfToken, onProgress, signal);
  try {
    return JSON.parse(text) as Asset;
  } catch {
    throw new Error("Ungültige Antwort vom Server.");
  }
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

export async function deleteAssetVersion(csrfToken: string, id: number, version: number): Promise<void> {
  await apiFetch(`/assets/${id}/versions/${version}`, { method: "DELETE" }, csrfToken);
}

export interface AssetMetadata {
  alt?: Record<string, string>;
  /** Localized; a plain string (legacy) applies to every language. */
  title?: LocalizedAssetText;
  copyright?: string;
  license?: string;
  /** Last valid day of the licence, YYYY-MM-DD. */
  license_until?: string;
  /** Where an imported image came from. */
  source_url?: string;
  focus_x?: number;
  focus_y?: number;
  seo_description?: LocalizedAssetText;
  /** Free, user-defined entries (name · type · optional language · value). */
  custom?: AssetCustomMetadata[];
}

// LocalizedAssetText: language code → text; the key "" holds the value
// for every language (also what a legacy plain string means).
export type LocalizedAssetText = string | Record<string, string>;

export function localizedAssetMap(value: LocalizedAssetText | undefined): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (typeof value === "string") return value ? { "": value } : {};
  return value;
}

export type AssetCustomMetadataType = "input" | "textarea" | "checkbox" | "date";

export interface AssetCustomMetadata {
  name: string;
  type: AssetCustomMetadataType;
  /** "" = valid for every language. */
  language: string;
  data: string | boolean;
}

export interface EmbeddedMetadataEntry {
  group: string;
  tag: string;
  value: unknown;
}

// getEmbeddedMetadata reads EXIF/IPTC/XMP/ICC/container tags from the
// asset file (read-only; available=false when the server lacks exiftool).
export async function getEmbeddedMetadata(id: number): Promise<{ available: boolean; entries: EmbeddedMetadataEntry[] }> {
  return apiJson(`/assets/${id}/embedded-metadata`);
}

export async function updateAssetMetadata(csrfToken: string, id: number, metadata: AssetMetadata): Promise<Asset> {
  return apiJson<Asset>(`/assets/${id}/metadata`, {
    method: "PUT",
    body: JSON.stringify({ metadata }),
  }, csrfToken);
}

export async function deleteAsset(csrfToken: string, id: number, force = false): Promise<void> {
  await apiFetch(`/assets/${id}${force ? "?force=true" : ""}`, { method: "DELETE" }, csrfToken);
}

// replaceAsset uploads a new version of an existing asset (same ID,
// relations keep working, old content stays as a version). Small
// files go through the direct replace endpoint; larger ones use
// the same resumable chunk stream as a fresh upload (the finalize
// carries replace_id instead of a parent).
export async function replaceAsset(
  csrfToken: string,
  id: number,
  file: File,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Asset> {
  if (file.size > MAX_CHUNK_UPLOAD_BYTES) {
    throw new Error(
      `Datei zu groß (${(file.size / (1024 * 1024)).toFixed(1)} MB, max. ${MAX_CHUNK_UPLOAD_BYTES / (1024 * 1024)} MB)`,
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return uploadChunkedAsset(csrfToken, null, file, onProgress, signal, id);
  }
  const form = new FormData();
  form.append("file", file);
  const text = await xhrUpload(`${apiAssetBase()}/assets/${id}/replace`, form, csrfToken, onProgress, signal);
  try {
    return JSON.parse(text) as Asset;
  } catch {
    throw new Error("Ungültige Antwort vom Server.");
  }
}

// clearAssetThumbnails deletes the generated previews (image
// thumbnail cache or video renditions/posters) so they regenerate
// from the current file on the next request.
export async function clearAssetThumbnails(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/assets/${id}/thumbnails`, { method: "DELETE" }, csrfToken);
}

// shareAsset sends inbox notifications about an asset to the named
// users; unknown usernames come back as missing.
export async function shareAsset(
  csrfToken: string,
  id: number,
  usernames: string[],
  message: string,
): Promise<{ sent: number; missing: string[] }> {
  return apiJson<{ sent: number; missing: string[] }>(`/assets/${id}/share`, {
    method: "POST",
    body: JSON.stringify({ usernames, message }),
  }, csrfToken);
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

export async function setAssetLocked(csrfToken: string, id: number, locked: boolean, subtree = false): Promise<void> {
  await apiFetch(`/assets/${id}/lock`, {
    method: "POST",
    body: JSON.stringify(subtree ? { locked, subtree: true } : { locked }),
  }, csrfToken);
}
