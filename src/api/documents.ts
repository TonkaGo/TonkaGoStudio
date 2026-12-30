// Documents API for the studio.
import { apiFetch, apiJson, ApiError } from "./client";

export interface Document {
  id: number;
  site_id: number;
  parent_id: number | null;
  key: string;
  path: string;
  type: "document" | "snippet" | "link" | "folder" | "email";
  template: string;
  controller?: string;
  static_enabled?: boolean;
  static_lifetime_minutes?: number;
  static_generated_at?: string | null;
  language: string;
  published: boolean;
  locked: boolean;
  seo_title: string;
  seo_description?: string;
  seo_canonical?: string;
  seo_robots?: string;
  nav_name: string;
  nav_title?: string;
  nav_hidden?: boolean;
  link_target: string;
  link_document_id: number | null;
  link_asset_id: number | null;
  // Email documents (editor-style): the mail envelope lives in the
  // settings; the editables are the body.
  email_subject?: string;
  email_from?: string;
  email_to?: string;
  email_reply_to?: string;
  email_cc?: string;
  email_bcc?: string;
  // child_count comes with the tree list endpoints (0 for single Get).
  child_count?: number;
  updated_at: string;
}

export interface DocumentEditableRow {
  name: string;
  type: string;
  data: unknown;
}

export interface DocumentSite {
  id: number;
  key: string;
  name: string;
  default_language: string;
  root_document_id: number | null;
  /** Path of the root document ("" without root). */
  root_path?: string;
  domains: string[];
  error_document_id: number | null;
  error_documents: Record<string, number>;
  redirect_to_main_domain: boolean;
  is_default: boolean;
  is_effective_default: boolean;
  /** Sender of the site's mails ("" = SMTP default). */
  mail_from?: string;
  mail_profile?: string;
  mail_profiles?: string[];
  /** Sender that applies: the site's own or the SMTP default. */
  effective_mail_from?: string;
}

export interface WysiwygStyle {
  label: string;
  tag: string;
  class: string;
}

export function listRootDocuments(): Promise<Document[]> {
  return apiJson<Document[]>("/documents");
}

export interface DocumentGridResult {
  items: Document[];
  page: number;
  per_page: number;
  total: number;
  pages: number;
}

// documentGrid lists all documents (recursively) with search, type
// filter and pagination for the global element selector search.
export async function documentGrid(params: {
  q?: string;
  type?: string;
  page?: number;
  per_page?: number;
}): Promise<DocumentGridResult> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.type) search.set("type", params.type);
  if (params.page) search.set("page", String(params.page));
  if (params.per_page) search.set("per_page", String(params.per_page));
  return apiJson<DocumentGridResult>(`/documents/grid?${search.toString()}`);
}

export function listWysiwygStyles(): Promise<WysiwygStyle[]> {
  return apiJson<WysiwygStyle[]>("/wysiwyg/styles");
}

export function listDocumentChildren(parentId: number, tag = 0): Promise<Document[]> {
  return apiJson<Document[]>(`/documents?parent_id=${parentId}${tag ? `&tag=${tag}` : ""}`);
}

export function listSites(): Promise<DocumentSite[]> {
  return apiJson<DocumentSite[]>("/documents/sites");
}

export async function createDocument(
  csrfToken: string,
  input: { site_id: number; parent_id?: number | null; key: string; type: string; language?: string; seo_title?: string; nav_name?: string },
): Promise<Document> {
  return apiJson<Document>("/documents", { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export async function getDocument(id: number, options?: { workingEditables?: boolean }): Promise<Document & { base_version?: number; editables: DocumentEditableRow[] }> {
  const suffix = options?.workingEditables ? "?editables=working" : "";
  return apiJson<Document & { editables: DocumentEditableRow[] }>(`/documents/${id}${suffix}`);
}

export async function updateDocumentSettings(
  csrfToken: string,
  id: number,
  settings: {
    template: string;
    controller: string;
    static_enabled: boolean;
    static_lifetime_minutes: number;
    language: string;
    seo_title: string;
    seo_description: string;
    seo_canonical: string;
    seo_robots: string;
    nav_name: string;
    nav_title: string;
    nav_hidden: boolean;
    link_target: string;
    link_document_id: number | null;
    link_asset_id: number | null;
  },
  baseVersion?: number,
): Promise<Document> {
  return apiJson<Document>(`/documents/${id}/settings`, {
    method: "PUT",
    body: JSON.stringify({ ...settings, base_version: baseVersion }),
  }, csrfToken);
}

export async function publishDocument(
  csrfToken: string,
  id: number,
  editables: DocumentEditableRow[],
  baseVersion?: number,
): Promise<{ version: number }> {
  return apiJson<{ version: number }>(`/documents/${id}/publish`, {
    method: "POST",
    body: JSON.stringify({ editables, base_version: baseVersion }),
  }, csrfToken);
}

// getDocumentDraft returns the calling user's autosave draft or null
// when none exists (204; older servers answered 404). The draft is private per document and user;
// "differs" marks work the plain working chain does not hold.
export async function getDocumentDraft(id: number): Promise<{ editables: DocumentEditableRow[]; updated_at: string; base_version: number | null; differs: boolean } | null> {
  try {
    const draft = await apiJson<{ editables: DocumentEditableRow[]; updated_at: string; base_version: number | null; differs: boolean } | undefined>(`/documents/${id}/draft`);
    return draft ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

// discardDocumentDraft removes the autosave draft ("Entwurf verwerfen").
export async function discardDocumentDraft(csrfToken: string, id: number): Promise<void> {
  try {
    await apiFetch(`/documents/${id}/draft`, { method: "DELETE" }, csrfToken);
  } catch (error) {
    // No draft exists before the debounce fires or when autosave is disabled.
    if (!(error instanceof ApiError && error.status === 404 && error.code === "not_found")) throw error;
  }
}

export interface DocumentVersion {
  number: number;
  kind: "save" | "publish" | "unpublish";
  note: string | null;
  restored_from: number | null;
  content_hash: string;
  created_at: string;
}

// getDocumentVersionData loads the contents of one version for the
// comparison.
export async function getDocumentVersionData(id: number, version: number): Promise<DocumentEditableRow[]> {
  return (await apiJson<{ editables: DocumentEditableRow[] }>(`/documents/${id}/versions/${version}`)).editables;
}

export function listDocumentVersions(id: number): Promise<DocumentVersion[]> {
  return apiJson<DocumentVersion[]>(`/documents/${id}/versions`);
}

// restoreDocumentVersion loads an old version into the working draft:
// preview and editor show it, publishing makes it live.
export async function restoreDocumentVersion(csrfToken: string, id: number, version: number, baseVersion?: number): Promise<{ version: number }> {
  return apiJson<{ version: number }>(`/documents/${id}/restore`, {
    method: "POST",
    body: JSON.stringify({ version, base_version: baseVersion }),
  }, csrfToken);
}

// publishDocumentVersion publishes one old version directly
// (editor-style "Version veröffentlichen"): the snapshot becomes
// live in one step.
export async function deleteDocumentVersion(csrfToken: string, id: number, version: number): Promise<void> {
  await apiFetch(`/documents/${id}/versions/${version}`, { method: "DELETE" }, csrfToken);
}

export async function publishDocumentVersion(csrfToken: string, id: number, version: number): Promise<{ version: number }> {
  return apiJson<{ version: number }>(`/documents/${id}/versions/${version}/publish`, {
    method: "POST",
    body: JSON.stringify({}),
  }, csrfToken);
}

// convertDocument changes the document type (page ↔ snippet ↔ link ↔
// email; refused for folders, roots, locked and published documents).
export async function convertDocument(csrfToken: string, id: number, type: string): Promise<Document> {
  return apiJson<Document>(`/documents/${id}/convert`, {
    method: "POST",
    body: JSON.stringify({ type }),
  }, csrfToken);
}

// listDocumentTranslations lists the members of the translation group.
export function listDocumentTranslations(id: number): Promise<Document[]> {
  return apiJson<Document[]>(`/documents/${id}/translations`);
}

// createDocumentTranslation creates a linked translation under the
// matching language folder (editor-style; inherit copies content).
export async function createDocumentTranslation(
  csrfToken: string,
  id: number,
  input: { language: string; inherit: boolean },
): Promise<Document> {
  return apiJson<Document>(`/documents/${id}/translations/create`, {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

// linkDocumentTranslation puts the target into the source's group.
export async function linkDocumentTranslation(csrfToken: string, id: number, targetId: number): Promise<void> {
  await apiFetch(`/documents/${id}/translations/${targetId}`, { method: "POST" }, csrfToken);
}

// unlinkDocumentTranslation removes the target from the group.
export async function unlinkDocumentTranslation(csrfToken: string, id: number, targetId: number): Promise<void> {
  await apiFetch(`/documents/${id}/translations/${targetId}`, { method: "DELETE" }, csrfToken);
}

export async function renameDocument(csrfToken: string, id: number, key: string): Promise<void> {
  await apiFetch(`/documents/${id}/rename`, {
    method: "POST",
    body: JSON.stringify({ key }),
  }, csrfToken);
}

export async function lockDocument(csrfToken: string, id: number, locked: boolean, subtree = false): Promise<void> {
  await apiFetch(`/documents/${id}/lock`, {
    method: "POST",
    body: JSON.stringify(subtree ? { locked, subtree: true } : { locked }),
  }, csrfToken);
}

export async function deleteDocument(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/documents/${id}`, { method: "DELETE" }, csrfToken);
}

export async function moveDocument(csrfToken: string, id: number, parentId: number | null): Promise<void> {
  await apiFetch(`/documents/${id}/move`, {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId }),
  }, csrfToken);
}

// copyDocument deep-copies the document (with its subtree) under the
// given parent and returns the new node's id and path.
export async function copyDocument(
  csrfToken: string,
  id: number,
  parentId: number | null,
): Promise<{ id: number; path: string }> {
  return apiJson<{ id: number; path: string }>(
    `/documents/${id}/copy`,
    { method: "POST", body: JSON.stringify({ parent_id: parentId }) },
    csrfToken,
  );
}

// listDocumentAreas returns the area names a template declares.
export async function listDocumentAreas(template: string, siteId?: number | null): Promise<{ areas: string[] }> {
  const params = new URLSearchParams({ template });
  if (siteId) params.set("site_id", String(siteId));
  return apiJson<{ areas: string[] }>(`/documents/areas?${params}`);
}

export interface DocumentSiteInput {
  root_document_id: number | null;
  domains: string[];
  error_document_id?: number | null;
  error_documents?: Record<string, number> | null;
  redirect_to_main_domain?: boolean;
  is_default?: boolean;
  mail_from?: string;
  mail_profile?: string;
  mail_profiles?: string[];
}

// removeDocumentHome turns a home page back into a normal page: it
// clears the root document of the site that owns it (the site row
// itself stays, so domains keep resolving to the remaining sites).
export async function removeDocumentHome(csrfToken: string, siteId: number): Promise<void> {
  await apiFetch(`/sites/${siteId}`, {
    method: "PUT",
    body: JSON.stringify({ root_document_id: null }),
  }, csrfToken);
}

// saveDocumentSite creates or updates the site definition of a home
// document (root, domains, error documents, default flag).
export async function saveDocumentSite(csrfToken: string, siteId: number | null, input: DocumentSiteInput): Promise<void> {
  await apiFetch(siteId ? `/sites/${siteId}` : "/sites", {
    method: siteId ? "PUT" : "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

// reorderDocuments writes the sibling order of one parent's children:
// the ids in their new order become sort_index 0..n.
export async function reorderDocuments(csrfToken: string, parentId: number | null, ids: number[]): Promise<void> {
  await apiFetch(`/documents/reorder`, {
    method: "POST",
    body: JSON.stringify({ parent_id: parentId, ids }),
  }, csrfToken);
}

export async function unpublishDocument(csrfToken: string, id: number): Promise<{ version: number }> {
  return apiJson<{ version: number }>(`/documents/${id}/unpublish`, { method: "POST", body: JSON.stringify({}) }, csrfToken);
}

export type PageCache = import("./schema").components["schemas"]["PageCache"];
export type CacheAction = "clear" | "site" | "warm";

export function documentCache(id: number, action?: CacheAction, csrf = "") {
  return apiJson<PageCache>(`/documents/${id}/cache`, action
    ? { method: "POST", body: JSON.stringify({ action }) }
    : { method: "GET" }, csrf);
}
