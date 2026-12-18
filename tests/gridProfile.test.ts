import { describe, expect, test } from "bun:test";

import { resolveColumnKeys, type ColumnDef } from "../src/studio/ui/gridProfile";

const defs: ColumnDef[] = [
  { key: "thumb", label: "Preview", byDefault: true },
  { key: "name", label: "Name", required: true, byDefault: true },
  { key: "size", label: "Size", byDefault: true },
  { key: "storage", label: "Storage" },
];

describe("resolveColumnKeys", () => {
  test("uses the defaults without a saved layout", () => {
    expect(resolveColumnKeys(defs)).toEqual(["thumb", "name", "size"]);
    expect(resolveColumnKeys(defs, [])).toEqual(["thumb", "name", "size"]);
  });

  test("keeps the saved order and drops unknown keys", () => {
    expect(resolveColumnKeys(defs, ["storage", "name", "gone", "size"])).toEqual(["storage", "name", "size"]);
  });

  test("a required column cannot be saved away", () => {
    expect(resolveColumnKeys(defs, ["storage", "size"])).toEqual(["name", "storage", "size"]);
    expect(resolveColumnKeys(defs, ["thumb"])).toEqual(["thumb", "name"]);
  });

  test("removes duplicates", () => {
    expect(resolveColumnKeys(defs, ["name", "name", "size"])).toEqual(["name", "size"]);
  });
});
