// Element extras API (properties, tags, notes) shared by documents,
// assets and objects.
import { apiFetch, apiJson } from "./client";

export type ElementKind = "document" | "asset" | "object";

export interface ElementProperty {
  key: string;
  type: string;
  data: string;
  inheritable: boolean;
  inherited: boolean;
  source_path?: string;
}

export interface Tag {
  id: number;
  name: string;
  parent_id: number | null;
  created_at: string;
}

export interface ElementNote {
  id: number;
  element_kind: ElementKind;
  element_id: number;
  type: string;
  title: string;
  description: string;
  username?: string;
  created_at: string;
}

export interface ElementExtrasSnapshot {
  properties: ElementProperty[];
  tags: Tag[];
  notes: ElementNote[];
}

export interface PredefinedProperty {
  id: number;
  name: string;
  key: string;
  type: string;
  data: string;
  description: string;
  inheritable: boolean;
  element_types: string[];
}

const base = "/elements";

export function elementExtras(kind: ElementKind, id: number): Promise<ElementExtrasSnapshot> {
  return apiJson<ElementExtrasSnapshot>(`${base}/${kind}/${id}/extras`);
}

export function setElementProperty(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  property: Partial<ElementProperty>,
): Promise<void> {
  return apiFetch(`${base}/${kind}/${id}/properties`, { method: "POST", body: JSON.stringify(property) }, csrfToken).then(
    () => undefined,
  );
}

export function deleteElementProperty(csrfToken: string, kind: ElementKind, id: number, key: string): Promise<void> {
  return apiFetch(`${base}/${kind}/${id}/properties/${encodeURIComponent(key)}`, { method: "DELETE" }, csrfToken).then(
    () => undefined,
  );
}

export function listTags(): Promise<Tag[]> {
  return apiJson<Tag[]>("/tags");
}

export function saveTag(
  csrfToken: string,
  tag: { id?: number; name: string; parent_id?: number | null },
): Promise<Tag> {
  const path = tag.id ? `/tags/${tag.id}` : "/tags";
  return apiJson<Tag>(path, { method: tag.id ? "PUT" : "POST", body: JSON.stringify(tag) }, csrfToken);
}

export function deleteTag(csrfToken: string, id: number): Promise<void> {
  return apiFetch(`/tags/${id}`, { method: "DELETE" }, csrfToken).then(() => undefined);
}

export function assignElementTag(csrfToken: string, kind: ElementKind, id: number, tagId: number): Promise<void> {
  return apiFetch(`${base}/${kind}/${id}/tags/${tagId}`, { method: "POST" }, csrfToken).then(() => undefined);
}

export function assignTagsToChildren(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  tagIDs: number[],
): Promise<{ count: number }> {
  return apiJson<{ count: number }>(`${base}/${kind}/${id}/tags-children`, {
    method: "POST",
    body: JSON.stringify({ tag_ids: tagIDs }),
  }, csrfToken);
}

export function unassignElementTag(csrfToken: string, kind: ElementKind, id: number, tagId: number): Promise<void> {
  return apiFetch(`${base}/${kind}/${id}/tags/${tagId}`, { method: "DELETE" }, csrfToken).then(() => undefined);
}

/** A note of the cross-element overview: the note plus its element path. */
export interface ElementNoteEntry extends ElementNote {
  path: string;
}

/** Newest notes of all elements the user may view. */
export function listNotesOverview(): Promise<ElementNoteEntry[]> {
  return apiJson<ElementNoteEntry[]>("/notes");
}

export function addElementNote(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  note: { title: string; description?: string; type?: string },
): Promise<ElementNote> {
  return apiJson<ElementNote>(`${base}/${kind}/${id}/notes`, { method: "POST", body: JSON.stringify(note) }, csrfToken);
}

export function deleteElementNote(csrfToken: string, kind: ElementKind, id: number, noteId: number): Promise<void> {
  return apiFetch(`${base}/${kind}/${id}/notes/${noteId}`, { method: "DELETE" }, csrfToken).then(() => undefined);
}

export function listPredefinedProperties(): Promise<PredefinedProperty[]> {
  return apiJson<PredefinedProperty[]>("/predefined-properties");
}

// listPredefinedForElement returns the definitions offered for one
// element (editor-style picker; plain view right is enough).
export function listPredefinedForElement(kind: ElementKind, id: number): Promise<PredefinedProperty[]> {
  return apiJson<PredefinedProperty[]>(`${base}/${kind}/${id}/predefined`);
}

export function savePredefinedProperty(
  csrfToken: string,
  definition: Partial<PredefinedProperty>,
): Promise<PredefinedProperty> {
  const path = definition.id ? `/predefined-properties/${definition.id}` : "/predefined-properties";
  return apiJson<PredefinedProperty>(
    path,
    { method: definition.id ? "PUT" : "POST", body: JSON.stringify(definition) },
    csrfToken,
  );
}

export function deletePredefinedProperty(csrfToken: string, id: number): Promise<void> {
  return apiFetch(`/predefined-properties/${id}`, { method: "DELETE" }, csrfToken).then(() => undefined);
}

export interface DependencyEdge {
  kind: string;
  target_kind: ElementKind;
  target_id: number;
  target_path?: string;
  field_name?: string;
}

export interface ElementDependencies {
  requires: DependencyEdge[];
  required_by: DependencyEdge[];
}

export function elementDependencies(kind: ElementKind, id: number): Promise<ElementDependencies> {
  return apiJson<ElementDependencies>(`/dependencies/${kind}/${id}`);
}

export interface ElementSchedule {
  id: number;
  version_number?: number;
  element_kind: ElementKind;
  element_id: number;
  action: "publish" | "unpublish" | "delete" | "publish_version";
  scheduled_at: string;
  user_id?: number;
  executed_at?: string;
  error?: string;
  created_at: string;
}

export function listElementSchedules(kind: ElementKind, id: number): Promise<ElementSchedule[]> {
  return apiJson<ElementSchedule[]>(`/elements/${kind}/${id}/schedules`);
}

export function addElementSchedule(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  input: { action: "publish" | "unpublish" | "delete" | "publish_version"; scheduled_at: string; version_number?: number },
): Promise<ElementSchedule> {
  return apiJson<ElementSchedule>(`/elements/${kind}/${id}/schedules`, {
    method: "POST",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function updateElementSchedule(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  scheduleId: number,
  input: { action: "publish" | "unpublish" | "delete" | "publish_version"; scheduled_at: string; version_number?: number },
): Promise<ElementSchedule> {
  return apiJson<ElementSchedule>(`/elements/${kind}/${id}/schedules/${scheduleId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  }, csrfToken);
}

export function deleteElementSchedule(
  csrfToken: string,
  kind: ElementKind,
  id: number,
  scheduleId: number,
): Promise<void> {
  return apiFetch(`/elements/${kind}/${id}/schedules/${scheduleId}`, { method: "DELETE" }, csrfToken).then(
    () => undefined,
  );
}
