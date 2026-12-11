import { describe, expect, it } from "bun:test";

import { moveRailKey, reorderRailKeys } from "../src/studio/railPins";
import { adminRailItems } from "../src/studio/PluginRail";

describe("rail pin ordering", () => {
  it("moves a key up and down without leaving the list", () => {
    expect(moveRailKey(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveRailKey(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveRailKey(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveRailKey(["a", "b", "c"], "missing", 1)).toEqual(["a", "b", "c"]);
  });

  it("reorders by drag index", () => {
    expect(reorderRailKeys(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorderRailKeys(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(reorderRailKeys(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(reorderRailKeys(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});

describe("admin rail items", () => {
  it("hides entries without the required permission", () => {
    const label = (key: string) => key;
    const none = adminRailItems(label, () => false).map((item) => item.key);
    expect(none).not.toContain("admin:users");
    expect(none).not.toContain("admin:settings");
    expect(none).toContain("admin:tags");

    const all = adminRailItems(label, () => true).map((item) => item.key);
    expect(all).toContain("admin:users");
    expect(all).toContain("admin:settings");
    expect(all).toContain("admin:class-list");
  });
});
