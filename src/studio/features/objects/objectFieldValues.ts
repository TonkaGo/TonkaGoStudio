// Pure object field value helpers extracted from ObjectTab:
// stored-data flattening, localized values, collection entry
// parsing and layout text. No React — unit-tested.

import type { ClassDefinition, ClassField } from "../../../api/types";

/** Per-language raw editor inputs of the localized fields. */
export type LocalizedData = Record<string, Record<string, string>>;

// flattenData turns stored object data into raw inputs for the
// non-localized fields (localized fields live in localizedData).
export function flattenData(definition: ClassDefinition | null, data: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!definition || typeof data !== "object" || data === null) {
    return result;
  }
  const stored = data as Record<string, unknown>;
  for (const field of definition.fields) {
    if (field.localized) {
      continue;
    }
    const value = stored[field.name];
    if (value === undefined || value === null) {
      result[field.name] = "";
      continue;
    }
    if (field.type === "relation" || field.type === "relations" || field.type === "asset" || field.type === "assets" || field.type === "daterange" || field.type === "quantityvalue") {
      result[field.name] = JSON.stringify(value);
      continue;
    }
    if (Array.isArray(value)) {
      // Field collections keep their structured shape as JSON.
      if (field.type === "fieldcollection" || field.type === "multiselect" || field.type === "countries" || field.type === "languages") {
        result[field.name] = JSON.stringify(value);
        continue;
      }
      result[field.name] = value.map(String).join(", ");
      continue;
    }
    result[field.name] = String(value);
  }
  return result;
}

// flattenLocalized extracts the per-language raw inputs of localized
// fields (missing languages stay empty strings on access).
export function flattenLocalized(definition: ClassDefinition | null, data: unknown): LocalizedData {
  const result: LocalizedData = {};
  if (!definition || typeof data !== "object" || data === null) {
    return result;
  }
  const stored = data as Record<string, unknown>;
  for (const field of definition.fields) {
    if (!field.localized) {
      continue;
    }
    const value = stored[field.name];
    if (value !== undefined && value !== null && typeof value === "object" && !Array.isArray(value)) {
      const languages = value as Record<string, unknown>;
      result[field.name] = Object.fromEntries(
        Object.entries(languages).map(([code, content]) => [
          code,
          content == null ? "" : ["relation", "relations", "asset", "assets", "fieldcollection", "multiselect", "countries", "languages", "daterange", "quantityvalue"].includes(field.type) ? JSON.stringify(content) : String(content),
        ]),
      );
    }
  }
  return result;
}

export function translateLayoutText(
  key: string | undefined,
  fallback: string | undefined,
  translations: Record<string, string>,
  showMissingKey = false,
): string {
  if (key) {
    const translated = translations[key]?.trim();
    if (translated) {
      return translated;
    }
  }
  return fallback?.trim() || (showMissingKey ? key : "") || "";
}

export function collectionEntryString(value: unknown, fieldType: string): string {
  if (value === undefined || value === null) return "";
  if (
    fieldType === "languages" ||
    fieldType === "daterange" ||
    fieldType === "quantityvalue" ||
    fieldType === "multiselect" ||
    fieldType === "countries"
  ) {
    return typeof value === "string" ? value : JSON.stringify(value);
  }
  return String(value);
}

export function parseCollectionEntryValue(fieldType: string, raw: string): unknown {
  if (fieldType === "languages" || fieldType === "daterange" || fieldType === "quantityvalue") {
    return raw === "" ? undefined : JSON.parse(raw);
  }
  if (fieldType === "multiselect" || fieldType === "countries") {
    return raw === "" ? [] : JSON.parse(raw);
  }
  if (fieldType === "checkbox" || fieldType === "newsletteractive" || fieldType === "newsletterconfirmed") {
    return raw === "true" || raw === "on" || raw === "1";
  }
  if (fieldType === "number" || fieldType === "slider") {
    return raw === "" ? undefined : Number(raw);
  }
  return raw;
}

export function sliderBoundsOf(field: ClassField): [number, number, number] {
  const opts = field.options ?? [];
  const parse = (index: number, fallback: number) => {
    const raw = opts[index];
    if (raw == null || raw === "") return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  };
  const min = parse(0, 0);
  const max = parse(1, 100);
  const step = parse(2, 1);
  return [min, max, step > 0 ? step : 1];
}

export function parseDateRangeValue(raw: string): { from: string; to: string } {
  if (!raw) return { from: "", to: "" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      const row = parsed as Record<string, unknown>;
      return {
        from: typeof row.from === "string" ? row.from : "",
        to: typeof row.to === "string" ? row.to : "",
      };
    }
  } catch {
    // legacy plain text: show nothing instead of throwing
  }
  return { from: "", to: "" };
}

export function parseQuantityValue(raw: string): { value: string; unit: string } {
  if (!raw) return { value: "", unit: "" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      const row = parsed as Record<string, unknown>;
      return {
        value: row.value == null ? "" : String(row.value),
        unit: typeof row.unit === "string" ? row.unit : "",
      };
    }
  } catch {
    // legacy plain text
  }
  return { value: "", unit: "" };
}
