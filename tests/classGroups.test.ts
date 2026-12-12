import { describe, expect, it } from "bun:test";

import { groupClasses, groupNameOfClass } from "../src/studio/features/schema/classGroups";
import type { Class } from "../src/api/types";

function cls(id: number, name: string, group?: string): Class {
  return { id, name, group_name: group, definition: { fields: [] }, created_at: "", updated_at: "" } as Class;
}

describe("groupClasses", () => {
  it("groups by group_name, sorted, ungrouped last", () => {
    const groups = groupClasses([
      cls(1, "Zeta", "Shop"),
      cls(2, "Alpha", "Shop"),
      cls(3, "Plain"),
      cls(4, "Beta", "Blog"),
      cls(5, "EmptyGroup", ""),
      cls(6, "Gamma", "Blog"),
    ]);
    expect(groups.map((g) => g.name)).toEqual(["Blog", "Shop", ""]);
    expect(groups[0].classes.map((c) => c.name)).toEqual(["Beta", "Gamma"]);
    expect(groups[1].classes.map((c) => c.name)).toEqual(["Alpha", "Zeta"]);
    expect(groups[2].classes.map((c) => c.name)).toEqual(["EmptyGroup", "Plain"]);
  });

  it("trims whitespace-only group names to ungrouped", () => {
    const groups = groupClasses([cls(1, "A", "  "), cls(2, "B", " Shop ")]);
    expect(groups.map((g) => g.name)).toEqual(["Shop", ""]);
  });

  it("resolves the group of a class by id", () => {
    const classes = [cls(7, "ShopOrder", "Shop"), cls(8, "Note")];
    expect(groupNameOfClass(classes, 7)).toBe("Shop");
    expect(groupNameOfClass(classes, "8")).toBe("");
    expect(groupNameOfClass(classes, 404)).toBe("");
  });
});
