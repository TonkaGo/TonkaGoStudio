// Filter state of the object, asset and document grids: what a saved filter holds
// and how its conditions compare. The server checks everything again.
import type { GridCondition } from "../../api/gridFilters";
import type { Document } from "../../api/documents";
import type { ClassField } from "../../api/types";

export type ConditionKind = "text" | "number" | "date" | "bool" | "list" | "other";

const KINDS: Record<string, ConditionKind> = {
  number: "number", slider: "number",
  date: "date", datetime: "date",
  checkbox: "bool", newsletteractive: "bool", newsletterconfirmed: "bool",
  multiselect: "list", countries: "list", languages: "list",
  input: "text", textarea: "text", wysiwyg: "text", select: "text", email: "text", firstname: "text", lastname: "text",
  gender: "text", country: "text", language: "text", color: "text", time: "text", urlslug: "text",
};

const OPS: Record<ConditionKind, string[]> = {
  text: ["contains", "equals", "not_equals", "empty", "not_empty"],
  number: ["equals", "not_equals", "min", "max", "empty", "not_empty"],
  date: ["equals", "min", "max", "empty", "not_empty"],
  bool: ["equals"],
  list: ["contains", "empty", "not_empty"],
  other: ["empty", "not_empty"],
};

export const MAX_CONDITIONS = 10;

export function conditionKind(field: ClassField): ConditionKind {
  return KINDS[field.type] ?? "other";
}

export function conditionOps(field: ClassField): string[] {
  return OPS[conditionKind(field)];
}

export function filterableFields(fields: ClassField[]): ClassField[] {
  return fields.filter((field) => field.type !== "password");
}

export function needsValue(op: string): boolean {
  return op !== "empty" && op !== "not_empty";
}

/** A fresh condition for a field, with its first operator. */
export function newCondition(field: ClassField, language: string): GridCondition {
  const condition: GridCondition = { field: field.name, op: conditionOps(field)[0] };
  if (conditionKind(field) === "bool") condition.value = "true";
  if (field.localized) condition.language = language;
  return condition;
}

/** Conditions that can run: known field and operator, value where needed. */
export function usableConditions(conditions: GridCondition[], fields: ClassField[]): GridCondition[] {
  const byName = new Map(filterableFields(fields).map((field) => [field.name, field]));
  return conditions.filter((condition) => {
    const field = byName.get(condition.field);
    return !!field && conditionOps(field).includes(condition.op) && (!needsValue(condition.op) || !!condition.value?.trim());
  });
}

export interface ObjectGridFilterState {
  class: string;
  q: string;
  published: "" | "true" | "false";
  tag: number;
  conditions: GridCondition[];
  order: string;
}

export interface AssetGridFilterState {
  q: string;
  type: string;
  tag: number;
  missing: "" | "title" | "alt" | "copyright" | "license";
  updated_from: string;
  updated_to: string;
  duplicates: boolean;
  license: "" | "expired" | "soon";
}

export interface DocumentGridFilterState {
  q: string;
  type: string;
  published: "" | "true" | "false";
  tag: number;
  updated_from: string;
  updated_to: string;
}

export const EMPTY_DOCUMENT_FILTER: DocumentGridFilterState = { q: "", type: "", published: "", tag: 0, updated_from: "", updated_to: "" };
export const EMPTY_OBJECT_FILTER: ObjectGridFilterState = { class: "", q: "", published: "", tag: 0, conditions: [], order: "" };
export const EMPTY_ASSET_FILTER: AssetGridFilterState = { q: "", type: "", tag: 0, missing: "", updated_from: "", updated_to: "", duplicates: false, license: "" };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const id = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0);

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | "" {
  return allowed.find((candidate) => candidate === value) ?? "";
}

/** Reads a saved object filter; unknown or broken parts are left out. */
export function parseObjectFilter(value: unknown): ObjectGridFilterState {
  const source = record(value);
  const conditions = Array.isArray(source.conditions) ? source.conditions : [];
  return {
    class: text(source.class),
    q: text(source.q),
    published: oneOf(source.published, ["true", "false"] as const),
    tag: id(source.tag),
    order: text(source.order),
    conditions: conditions.map(record).filter((entry) => text(entry.field) && text(entry.op)).slice(0, MAX_CONDITIONS).map((entry) => ({
      field: text(entry.field),
      op: text(entry.op),
      ...(text(entry.value) ? { value: text(entry.value) } : {}),
      ...(text(entry.language) ? { language: text(entry.language) } : {}),
    })),
  };
}

export function parseAssetFilter(value: unknown): AssetGridFilterState {
  const source = record(value);
  return {
    q: text(source.q),
    type: text(source.type),
    tag: id(source.tag),
    missing: oneOf(source.missing, ["title", "alt", "copyright", "license"] as const),
    updated_from: text(source.updated_from),
    updated_to: text(source.updated_to),
    duplicates: source.duplicates === true,
    license: oneOf(source.license, ["expired", "soon"] as const),
  };
}

export function parseDocumentFilter(value: unknown): DocumentGridFilterState {
  const source = record(value);
  return {
    q: text(source.q),
    type: text(source.type),
    published: oneOf(source.published, ["true", "false"] as const),
    tag: id(source.tag),
    updated_from: text(source.updated_from),
    updated_to: text(source.updated_to),
  };
}

/** The local calendar day of a timestamp as YYYY-MM-DD. */
function dayOf(timestamp: string): string {
  const date = new Date(timestamp);
  const part = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
}

/** Whether a loaded document passes the filter. The server applies the
    tag; folders have no publication state, so a state leaves them out. */
export function matchesDocument(document: Document, filter: DocumentGridFilterState, typeLabel: string): boolean {
  const needle = filter.q.trim().toLowerCase();
  if (filter.type && document.type !== filter.type) return false;
  if (filter.published && (document.type === "folder" || String(document.published) !== filter.published)) return false;
  const day = dayOf(document.updated_at);
  if (filter.updated_from && day < filter.updated_from) return false;
  if (filter.updated_to && day > filter.updated_to) return false;
  return !needle || `${document.key} ${document.path} ${typeLabel}`.toLowerCase().includes(needle);
}
