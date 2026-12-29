// Typed endpoint functions for the studio API (thin wrappers over the
// central client).

import type { GridCondition } from "./gridFilters";
import { ApiError, apiFetch, apiJson } from "./client";
import type {
  Class,
  ClassDefinition,
  LoginOptions,
  ObjectDetail,
  ObjectKind,
  ObjectNode,
  PasskeyInfo,
  SessionResponse,
  TwoFactorRequired,
  VersionResult,
} from "./types";

// --- auth ---

export async function login(username: string, password: string): Promise<SessionResponse | TwoFactorRequired> {
  return apiJson<SessionResponse | TwoFactorRequired>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export async function logout(csrfToken: string): Promise<void> {
  await apiFetch("/auth/logout", { method: "POST" }, csrfToken);
}

export async function me(): Promise<SessionResponse> {
  return apiJson<SessionResponse>("/auth/me");
}

export async function loginOptions(): Promise<LoginOptions> {
  return apiJson<LoginOptions>("/auth/login-options");
}

export interface LoginTranslations {
  languages: string[];
  translations: { key: string; language: string; text: string }[];
}

// loginTranslations is public: the `login.*` texts and the languages
// with studio translations, for the sign-in page before a session exists.
export async function loginTranslations(): Promise<LoginTranslations> {
  return apiJson<LoginTranslations>("/auth/login-translations");
}

export async function verifyEmailCode(code: string): Promise<SessionResponse> {
  return apiJson<SessionResponse>("/auth/verify-email-code", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function listPasskeys(): Promise<{ passkeys: PasskeyInfo[]; twofa_email: boolean; passkey_enabled: boolean }> {
  return apiJson("/auth/me/passkeys");
}

export async function deletePasskey(id: string, csrfToken: string): Promise<void> {
  await apiFetch(`/auth/me/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }, csrfToken);
}

export async function setEmailTwoFA(enabled: boolean, csrfToken: string): Promise<void> {
  await apiFetch("/auth/me/twofa-email", {
    method: "POST",
    body: JSON.stringify({ enabled }),
  }, csrfToken);
}

export function oidcLoginURL(): string {
  return "/admin/api/v1/auth/oidc/login";
}

// --- search and field types ---

export interface SearchResult {
  classes: { id: number; name: string; definition: ClassDefinition }[];
  objects: { id: number; path: string; type: string; class_name: string | null; published: boolean }[];
}

export async function search(query: string): Promise<SearchResult> {
  return apiJson<SearchResult>(`/search?q=${encodeURIComponent(query)}`);
}

export interface FieldType {
  name: string;
  label: string;
  group: string;
  editor_kind: string;
  requires_options: boolean;
}

export async function listFieldTypes(): Promise<FieldType[]> {
  return apiJson<FieldType[]>("/fieldtypes");
}

export interface PluginNavigationItem {
  key: string;
  label: string;
  page_label?: string;
  icon?: string;
  parent?: string;
  route: string;
  sidebar?: boolean;
  /** Studio navigation group key (e.g. "seo"); unknown or empty → Extensions. */
  group?: string;
}

export interface PluginRegistration {
  key: string;
  studio_module?: string;
  name: string;
  version: string;
  description?: string;
  navigation?: PluginNavigationItem[];
  routes?: { method: string; path: string }[];
  class_keys?: string[];
  brick_keys?: string[];
  // version_notice warns that the installed core or studio is older
  // than the bundle declared it needs (min_core / min_studio). Empty
  // when the requirements are met.
  version_notice?: string;
}

export async function listPlugins(): Promise<PluginRegistration[]> {
  return apiJson<PluginRegistration[]>("/plugins");
}

// --- classes ---

export async function listClasses(): Promise<Class[]> {
  return apiJson<Class[]>("/classes");
}

export async function createClass(
  csrfToken: string,
  name: string,
  group: string,
  definition: ClassDefinition,
): Promise<{ id: number; key: string; name: string }> {
  return apiJson<{ id: number; key: string; name: string }>("/classes", {
    method: "POST",
    body: JSON.stringify({ name, group_name: group, definition }),
  }, csrfToken);
}

export async function updateClass(
  csrfToken: string,
  id: number,
  definition: ClassDefinition,
): Promise<void> {
  await apiFetch(`/classes/${id}`, { method: "PUT", body: JSON.stringify({ definition }) }, csrfToken);
}

// updateClassWithConfirmation performs the class update. When the server
// answers 422 (data loss) it returns the analysis instead of throwing.
export async function updateClassWithConfirmation(
  csrfToken: string,
  id: number,
  definition: ClassDefinition,
  confirmDataLoss: boolean,
  name: string,
  groupName: string,
): Promise<"saved" | DataLossChange[]> {
  const { status, body } = await apiRaw(`/classes/${id}`, {
    method: "PUT",
    body: JSON.stringify({
      definition,
      confirm_data_loss: confirmDataLoss,
      name,
      group_name: groupName,
    }),
  }, csrfToken);
  if (status >= 200 && status < 300) {
    return "saved";
  }
  if (status === 422 && (body as { error?: { code?: string } })?.error?.code === "data_loss") {
    return (body.changes as DataLossChange[]) ?? [];
  }
  // Map the remaining statuses to the typed error for the callers.
  throw new ApiError(
    status,
    (body as { error?: { code?: string; message?: string; fields?: Record<string, string[]> } })?.error?.code ?? "internal_error",
    (body as { error?: { message?: string } })?.error?.message ?? "Request failed",
    (body as { error?: { fields?: Record<string, string[]> } })?.error?.fields ?? {},
  );
}

export interface DataLossChange {
  kind: string;
  old_name: string;
  new_name?: string;
  migratable: boolean;
  reason: string;
}

// apiRaw decodes a response with top-level extras; the body is returned
// as raw any so callers can read both envelope and extras.
export async function apiRaw(path: string, init: RequestInit, csrfToken?: string): Promise<{ status: number; body: any }> {
  const response = await apiFetch(path, init, csrfToken);
  const body = response.status === 204 ? null : await response.json();
  return { status: response.status, body };
}

export async function deleteClass(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/classes/${id}`, { method: "DELETE" }, csrfToken);
}

// --- objects ---

// --- object grid (editor-style table over all objects) ---

export interface ObjectGridRow {
  grid_linked?: boolean | null;
  id: number;
  key: string;
  path: string;
  class: string;
  published: boolean;
  data: Record<string, unknown>;
  completeness?: Record<string, number> | null;
  created_at: string;
  updated_at: string;
}

export interface ObjectGridResult {
  items: ObjectGridRow[];
  page: number;
  per_page: number;
  total: number;
  pages: number;
}

export async function objectGrid(params: {
  class?: string;
  q?: string;
  published?: string;
  order?: string;
  page?: number;
  per_page?: number;
  parent?: number;
  tag?: number;
  conditions?: GridCondition[];
}): Promise<ObjectGridResult> {
  const search = new URLSearchParams();
  if (params.class) search.set("class", params.class);
  if (params.q) search.set("q", params.q);
  if (params.published) search.set("published", params.published);
  if (params.order) search.set("order", params.order);
  if (params.page) search.set("page", String(params.page));
  if (params.per_page) search.set("per_page", String(params.per_page));
  if (params.parent) search.set("parent", String(params.parent));
  if (params.tag) search.set("tag", String(params.tag));
  if (params.conditions?.length) search.set("conditions", JSON.stringify(params.conditions));
  return apiJson<ObjectGridResult>(`/objects/grid?${search.toString()}`);
}

export async function listRoots(): Promise<ObjectNode[]> {
  return apiJson<ObjectNode[]>("/objects");
}

export async function listChildren(parentId: number): Promise<ObjectNode[]> {
  return apiJson<ObjectNode[]>(`/objects?parent_id=${parentId}`);
}

export async function reorderObjects(csrfToken: string, parentId: number | null, ids: number[]): Promise<void> {
  await apiFetch("/objects/reorder", {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId, ids }),
  }, csrfToken);
}

export async function createObject(
  csrfToken: string,
  input: {
    kind: ObjectKind;
    key: string;
    parent_id?: number | null;
    class?: string;
    data?: unknown;
    sort_index?: number;
    inherit_parent?: boolean;
  },
): Promise<ObjectNode> {
  return apiJson<ObjectNode>("/objects", { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export async function saveInheritedObject(
  csrfToken: string,
  id: number,
  overrides: Record<string, unknown>,
  baseVersion: number,
): Promise<VersionResult> {
  return apiJson<VersionResult>(`/objects/${id}`, {
    method: "PUT",
    body: JSON.stringify({ overrides, base_version: baseVersion }),
  }, csrfToken);
}

export async function getObject(id: number): Promise<ObjectDetail> {
  return apiJson<ObjectDetail>(`/objects/${id}`);
}

export async function saveObject(
  csrfToken: string,
  id: number,
  data: unknown,
  baseVersion: number,
  note?: string,
): Promise<VersionResult> {
  return apiJson<VersionResult>(`/objects/${id}`, {
    method: "PUT",
    body: JSON.stringify({ data, base_version: baseVersion, note }),
  }, csrfToken);
}

export async function publishObject(csrfToken: string, id: number, baseVersion: number): Promise<VersionResult> {
  return apiJson<VersionResult>(`/objects/${id}/publish`, {
    method: "POST",
    body: JSON.stringify({ base_version: baseVersion }),
  }, csrfToken);
}

export async function unpublishObject(csrfToken: string, id: number, baseVersion: number): Promise<VersionResult> {
  return apiJson<VersionResult>(`/objects/${id}/unpublish`, {
    method: "POST",
    body: JSON.stringify({ base_version: baseVersion }),
  }, csrfToken);
}

export async function deleteObjectVersion(csrfToken: string, id: number, version: number): Promise<void> {
  await apiFetch(`/objects/${id}/versions/${version}`, { method: "DELETE" }, csrfToken);
}

export async function restoreObject(csrfToken: string, id: number, number_: number): Promise<VersionResult> {
  return apiJson<VersionResult>(`/objects/${id}/restore`, {
    method: "POST",
    body: JSON.stringify({ number: number_ }),
  }, csrfToken);
}

// getObjectVersionData loads one version's stored snapshot data for
// the version-history field preview.
export async function getObjectVersionData(id: number, version: number): Promise<Record<string, unknown>> {
  const response = await apiJson<{ number: number; data: Record<string, unknown> }>(`/objects/${id}/versions/${version}`);
  return response.data;
}

export async function deleteObject(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/objects/${id}`, { method: "DELETE" }, csrfToken);
}

export async function renameObject(csrfToken: string, id: number, key: string): Promise<void> {
  await apiFetch(`/objects/${id}/rename`, {
    method: "POST",
    body: JSON.stringify({ key }),
  }, csrfToken);
}

export async function setObjectLocked(csrfToken: string, id: number, locked: boolean): Promise<void> {
  await apiFetch(`/objects/${id}/lock`, {
    method: "POST",
    body: JSON.stringify({ locked }),
  }, csrfToken);
}

// --- tree move ---

export async function moveObject(csrfToken: string, id: number, parentId: number | null): Promise<void> {
  await apiFetch(`/objects/${id}/move`, {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId }),
  }, csrfToken);
}

// copyObject deep-copies the object (with its subtree) under the
// given parent and returns the new node's id and path.
export async function copyObject(
  csrfToken: string,
  id: number,
  parentId: number | null,
): Promise<{ id: number; path: string }> {
  return apiJson<{ id: number; path: string }>(
    `/objects/${id}/copy`,
    { method: "POST", body: JSON.stringify({ parent_id: parentId }) },
    csrfToken,
  );
}

/** Stores the image as the picture of the signed-in user. */
export function setAvatar(image: Blob, csrfToken: string): Promise<{ avatar: string }> {
  return apiJson<{ avatar: string }>("/auth/me/avatar", { method: "PUT", body: image, headers: { "Content-Type": image.type } }, csrfToken);
}

export function deleteAvatar(csrfToken: string): Promise<void> {
  return apiJson<void>("/auth/me/avatar", { method: "DELETE" }, csrfToken);
}
