import { t } from "../../i18n";
import type { ClassDefinition, ClassField } from "../../../api/types";

export type LocalizedData = Record<string, Record<string, string>>;

export function buildInheritedOverrides(
  definition: ClassDefinition,
  data: Record<string, string>,
  localizedData: LocalizedData,
  overrides: Record<string, unknown>,
  changed: Record<string, string[]>,
): Record<string, unknown> {
  const result = { ...overrides };
  for (const field of definition.fields) {
    const languages = changed[field.name];
    if (!languages) continue;
    if (!field.localized) {
      result[field.name] = parseFieldValue(field, data[field.name] ?? "") ?? null;
      continue;
    }
    const previous = result[field.name];
    const own = typeof previous === "object" && previous !== null && !Array.isArray(previous)
      ? { ...previous as Record<string, unknown> } : {};
    for (const language of languages) {
      own[language] = parseFieldValue(field, localizedData[field.name]?.[language] ?? "") ?? null;
    }
    result[field.name] = own;
  }
  return result;
}

export function removeInheritedOverride(
  overrides: Record<string, unknown>, field: ClassField, language: string,
): Record<string, unknown> {
  const result = { ...overrides };
  const previous = result[field.name];
  if (!field.localized || previous === null || typeof previous !== "object" || Array.isArray(previous)) {
    delete result[field.name];
    return result;
  }
  const localized = { ...previous as Record<string, unknown> };
  delete localized[language];
  if (Object.keys(localized).length === 0) delete result[field.name];
  else result[field.name] = localized;
  return result;
}

export function parseCollectionEntries(raw: string): { type: string; data: Record<string, unknown> }[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(t("collections.invalid_data"));
  return parsed.map((entry: unknown) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error(t("collections.invalid_entry"));
    const row = entry as Record<string, unknown>;
    if (typeof row.type !== "string" || !row.type ||
        (row.data != null && (typeof row.data !== "object" || Array.isArray(row.data)))) {
      throw new Error(t("collections.invalid_entry"));
    }
    return { ...row, type: row.type, data: (row.data as Record<string, unknown> | null | undefined) ?? {} };
  });
}

export function parseMultiselectValue(raw: string): string[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === "string")) {
    throw new Error(t("objects.invalid_multiselect"));
  }
  return parsed;
}

export function buildObjectData(
  definition: ClassDefinition | null,
  data: Record<string, string>,
  localizedData: LocalizedData,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!definition) {
    return result;
  }
  for (const field of definition.fields) {
    if (field.localized) {
      const localized = localizedData[field.name] ?? {};
      if (["relation", "relations", "asset", "assets", "multiselect", "fieldcollection", "languages", "daterange", "quantityvalue"].includes(field.type)) {
        result[field.name] = Object.fromEntries(
          Object.entries(localized)
            .filter(([, value]) => value !== "" || field.type === "multiselect" || field.type === "fieldcollection")
            .map(([language, value]) => [language, parseFieldValue(field, value)]),
        );
      } else {
        result[field.name] = { ...localized };
      }
      continue;
    }
    result[field.name] = parseFieldValue(field, data[field.name] ?? "");
  }
  return result;
}

function parseFieldValue(field: ClassField, raw: string): unknown {
  switch (field.type) {
    case "asset":
    case "relation":
      return raw === "" ? undefined : JSON.parse(raw);
    case "assets":
    case "relations":
      return raw === "" ? [] : JSON.parse(raw);
    case "checkbox":
    case "newsletteractive":
    case "newsletterconfirmed":
      return raw === "true" || raw === "on" || raw === "1";
    case "number":
      return raw === "" ? undefined : Number(raw);
    case "fieldcollection":
      return parseCollectionEntries(raw);
    case "countries":
      return parseMultiselectValue(raw);
    case "languages":
      return parseMultiselectValue(raw);
    case "slider":
      return raw === "" ? undefined : Number(raw);
    case "daterange":
      return raw === "" ? undefined : JSON.parse(raw);
    case "quantityvalue":
      return raw === "" ? undefined : JSON.parse(raw);
    case "multiselect":
      return parseMultiselectValue(raw);
    default:
      return raw;
  }
}
