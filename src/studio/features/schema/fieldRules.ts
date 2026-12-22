import type { ClassField } from "../../../api/types";

// Rule options of a class field as the form edits them. Numbers stay text
// so that an empty input means "no limit" and 0 remains a valid limit.
export interface EditableRules {
  min: string;
  max: string;
  min_length: string;
  max_length: string;
  pattern: string;
  completeness: boolean;
}

export const noRules: EditableRules = {
  min: "", max: "", min_length: "", max_length: "", pattern: "", completeness: false,
};

export const hasNumberRules = (type: string) => type === "number";
export const hasTextRules = (type: string) => type === "input" || type === "textarea";

export function editableRules(field: ClassField): EditableRules {
  return {
    min: field.min?.toString() ?? "",
    max: field.max?.toString() ?? "",
    min_length: field.min_length ? String(field.min_length) : "",
    max_length: field.max_length ? String(field.max_length) : "",
    pattern: field.pattern ?? "",
    completeness: field.completeness ?? false,
  };
}

// ruleDefinition returns the rules that fit the field type; rules of a
// former type are dropped instead of failing on the server.
export function ruleDefinition(type: string, rules: EditableRules): Partial<ClassField> {
  const result: Partial<ClassField> = {};
  const limit = (key: "min" | "max" | "min_length" | "max_length") => {
    if (rules[key].trim() !== "") result[key] = Number(rules[key]);
  };
  if (hasNumberRules(type)) {
    limit("min");
    limit("max");
  }
  if (hasTextRules(type)) {
    limit("min_length");
    limit("max_length");
    if (rules.pattern.trim() !== "") result.pattern = rules.pattern.trim();
  }
  if (rules.completeness) result.completeness = true;
  return result;
}
