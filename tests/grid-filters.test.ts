import { describe, expect, test } from "bun:test";

import type { Document } from "../src/api/documents";
import type { ClassField } from "../src/api/types";
import { conditionOps, EMPTY_DOCUMENT_FILTER, matchesDocument, newCondition, parseAssetFilter, parseDocumentFilter, parseObjectFilter, usableConditions } from "../src/studio/shared/gridFilters";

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

  test("documents are narrowed by type, state, day and text", () => {
    const page = { key: "about", path: "/en/about", type: "document", published: true, updated_at: new Date(2026, 4, 10, 23, 30).toISOString() } as Document;
    const folder = { ...page, key: "team", path: "/en/team", type: "folder", published: false } as Document;
    const match = (document: Document, patch: object) => matchesDocument(document, { ...EMPTY_DOCUMENT_FILTER, ...patch }, "Page");
    expect(match(page, {})).toBe(true);
    expect(match(page, { type: "folder" })).toBe(false);
    expect(match(page, { published: "true" })).toBe(true);
    expect(match(page, { published: "false" })).toBe(false);
    expect(match(folder, { published: "false" })).toBe(false);
    expect(match(page, { updated_from: "2026-05-10", updated_to: "2026-05-10" })).toBe(true);
    expect(match(page, { updated_from: "2026-05-11" })).toBe(false);
    expect(match(page, { updated_to: "2026-05-09" })).toBe(false);
    expect(match(page, { q: " ABOUT " })).toBe(true);
    expect(match(page, { q: "contact" })).toBe(false);
    expect(parseDocumentFilter({ published: "maybe", tag: 3, q: 1 })).toEqual({ ...EMPTY_DOCUMENT_FILTER, tag: 3 });
  });
});
