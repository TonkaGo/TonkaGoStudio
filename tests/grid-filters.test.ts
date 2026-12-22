import { describe, expect, test } from "bun:test";

import type { ClassField } from "../src/api/types";
import { conditionOps, newCondition, parseAssetFilter, parseObjectFilter, usableConditions } from "../src/studio/shared/gridFilters";

const fields: ClassField[] = [
  { name: "title", type: "input", localized: true },
  { name: "active", type: "checkbox" },
  { name: "secret", type: "password" },
  { name: "photo", type: "asset" },
];

describe("grid filters", () => {
  test("a new condition fits its field", () => {
    expect(newCondition(fields[0], "de")).toEqual({ field: "title", op: "contains", language: "de" });
    expect(newCondition(fields[1], "de")).toEqual({ field: "active", op: "equals", value: "true" });
    expect(conditionOps(fields[3])).toEqual(["empty", "not_empty"]);
  });

  test("incomplete, unknown and password conditions do not run", () => {
    expect(usableConditions([
      { field: "title", op: "contains", value: " " },
      { field: "title", op: "empty", language: "de" },
      { field: "title", op: "min", value: "1" },
      { field: "secret", op: "empty" },
      { field: "gone", op: "empty" },
    ], fields)).toEqual([{ field: "title", op: "empty", language: "de" }]);
  });

  test("a broken saved filter falls back to defaults", () => {
    expect(parseObjectFilter({ class: 5, tag: -1, published: "maybe", conditions: [null, { field: "a" }, { field: "a", op: "empty", value: 3 }] }))
      .toEqual({ class: "", q: "", published: "", tag: 0, order: "", conditions: [{ field: "a", op: "empty" }] });
    expect(parseAssetFilter(null)).toEqual({ q: "", type: "", tag: 0, missing: "", updated_from: "", updated_to: "", duplicates: false, license: "" });
    expect(parseAssetFilter({ missing: "alt", tag: 4 })).toMatchObject({ missing: "alt", tag: 4 });
  });
});
