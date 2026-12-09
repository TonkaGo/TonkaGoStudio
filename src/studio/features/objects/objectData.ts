import type { ClassDefinition, ClassField } from "../../../api/types";

export type LocalizedData = Record<string, Record<string, string>>;

export function parseCollectionEntries(raw: string): { type: string; data: Record<string, unknown> }[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Ungültige Feldsammlung.");
  return parsed.map((entry: unknown) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error("Ungültiger Feldsammlungseintrag.");
    const row = entry as Record<string, unknown>;
    if (typeof row.type !== "string" || !row.type ||
        (row.data != null && (typeof row.data !== "object" || Array.isArray(row.data)))) {
      throw new Error("Ungültiger Feldsammlungseintrag.");
    }
    return { ...row, type: row.type, data: (row.data as Record<string, unknown> | null | undefined) ?? {} };
  });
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
      if (["relation", "relations", "asset", "assets"].includes(field.type)) {
        result[field.name] = Object.fromEntries(
          Object.entries(localized)
            .filter(([, value]) => value !== "")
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
      return raw === "true" || raw === "on" || raw === "1";
    case "number":
      return raw === "" ? undefined : Number(raw);
    case "fieldcollection":
      return parseCollectionEntries(raw);
    default:
      return raw;
  }
}
