import type { ClassDefinition, ClassField } from "../../api/types";

export type LocalizedData = Record<string, Record<string, string>>;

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
      result[field.name] = { ...(localizedData[field.name] ?? {}) };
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
      return raw === "" ? undefined : Number(raw);
    case "assets":
    case "relations":
      return raw === ""
        ? []
        : raw
            .split(",")
            .map((part) => Number(part.trim()))
            .filter((value) => Number.isFinite(value) && value > 0);
    case "checkbox":
      return raw === "true" || raw === "on" || raw === "1";
    case "number":
      return raw === "" ? undefined : Number(raw);
    case "fieldcollection":
      if (raw === "") {
        return [];
      }
      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    default:
      return raw;
  }
}
