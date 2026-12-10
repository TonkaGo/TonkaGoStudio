import { describe, expect, test } from "bun:test";

import { applyLayoutDrop, moveLayoutNode } from "../src/studio/features/schema/classLayoutTree";
import type { ClassLayoutNode } from "../src/api/types";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "objects.localized_fields": "Lokalisierte Felder",
    "schema.field": "Feld",
    "schema.fields_count": "Felder",
    "schema.localizedfields": "Lokalisierte Felder",
  },
}));

describe("applyLayoutDrop", () => {
  test("inserts an unplaced field once", () => {
    const layout: ClassLayoutNode[] = [{ type: "field", field: "title" }];

    expect(
      applyLayoutDrop(layout, { kind: "field", field: "description" }, { parentPath: [], index: 1 }),
    ).toEqual([
      { type: "field", field: "title" },
      { type: "field", field: "description" },
    ]);
    expect(
      applyLayoutDrop(layout, { kind: "field", field: "title" }, { parentPath: [], index: 1 }),
    ).toBeNull();
  });

  test("moves a root field into a group after the group index shifts", () => {
    const layout: ClassLayoutNode[] = [
      { type: "field", field: "title" },
      { type: "group", title: "Content", children: [{ type: "field", field: "body" }] },
    ];

    expect(
      applyLayoutDrop(layout, { kind: "move", path: [0] }, { parentPath: [1], index: 1 }),
    ).toEqual([
      { type: "group", title: "Content", children: [{ type: "field", field: "body" }, { type: "field", field: "title" }] },
    ]);
  });

  test("reorders siblings without duplicating a field", () => {
    const layout: ClassLayoutNode[] = [
      { type: "field", field: "title" },
      { type: "field", field: "body" },
    ];

    expect(
      applyLayoutDrop(layout, { kind: "move", path: [0] }, { parentPath: [], index: 2 }),
    ).toEqual([{ type: "field", field: "body" }, { type: "field", field: "title" }]);
  });

  test("moves a nested node up and down within its container", () => {
    const layout: ClassLayoutNode[] = [
      {
        type: "group",
        title: "Content",
        children: [{ type: "field", field: "title" }, { type: "field", field: "body" }],
      },
    ];

    expect(moveLayoutNode(layout, [0, 1], -1)[0].children).toEqual([
      { type: "field", field: "body" },
      { type: "field", field: "title" },
    ]);
    expect(moveLayoutNode(layout, [0, 0], -1)).toBe(layout);
  });

  test("localized-fields containers accept nested fields", () => {
    const layout: ClassLayoutNode[] = [
      { type: "localizedfields", title: "Lokalisierte Felder", children: [] },
    ];

    expect(
      applyLayoutDrop(layout, { kind: "field", field: "title" }, { parentPath: [0], index: 0 }),
    ).toEqual([
      { type: "localizedfields", title: "Lokalisierte Felder", children: [{ type: "field", field: "title" }] },
    ]);
  });

  test("rejects drops into a node's own subtree and invalid tab children", () => {
    const layout: ClassLayoutNode[] = [
      { type: "group", title: "Content", children: [] },
      { type: "tabs", children: [{ type: "tab", title: "Main", children: [] }] },
    ];

    expect(
      applyLayoutDrop(layout, { kind: "move", path: [0] }, { parentPath: [0], index: 0 }),
    ).toBeNull();
    expect(
      applyLayoutDrop(layout, { kind: "palette", node: { type: "group", title: "Nested" } }, { parentPath: [1], index: 1 }),
    ).toBeNull();
  });
});
