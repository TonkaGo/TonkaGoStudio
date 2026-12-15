import { describe, expect, test } from "bun:test";

import { groupByGroupName, groupClasses } from "../src/studio/features/schema/classGroups";
import type { Class } from "../src/api/types";

describe("groupByGroupName", () => {
  test("groups sorted by name, ungrouped last, items sorted by label", () => {
    const items = [
      { name: "b", group: "Zeta" },
      { name: "a", group: "" },
      { name: "d", group: "Alpha" },
      { name: "c", group: "Alpha" },
    ];
    const groups = groupByGroupName(items, (item) => item.group, (item) => item.name);
    expect(groups.map((group) => group.name)).toEqual(["Alpha", "Zeta", ""]);
    expect(groups[0].items.map((item) => item.name)).toEqual(["c", "d"]);
    expect(groups[2].items.map((item) => item.name)).toEqual(["a"]);
  });

  test("groupClasses keeps the class grouping semantics", () => {
    const classes = [
      { name: "Bravo", group_name: "G2" },
      { name: "Alpha", group_name: "G1" },
      { name: "Charlie" },
    ] as unknown as Class[];
    const groups = groupClasses(classes);
    expect(groups.map((group) => group.name)).toEqual(["G1", "G2", ""]);
    expect(groups[0].classes.map((classRow) => classRow.name)).toEqual(["Alpha"]);
  });
});
