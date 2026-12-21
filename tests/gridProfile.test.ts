import { describe, expect, test } from "bun:test";

import { folderGridKey, resolveColumnKeys, type ColumnDef } from "../src/studio/ui/gridProfile";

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

test("folder layouts are separate for each kind, folder and class", () => {
  const keys = [
    folderGridKey("document", 1), folderGridKey("asset", 1), folderGridKey("object", 1),
    folderGridKey("object", 2), folderGridKey("object", 1, 2), folderGridKey("object", 1, 3),
  ];
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of keys) expect(key).toMatch(/^[a-z0-9][a-z0-9._-]{0,63}$/);
});
