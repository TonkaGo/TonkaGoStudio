import { expect, test } from "bun:test";
import { isElementDrag, reorderIndex, rowPosition } from "../src/studio/ui/dragDrop";

test("tree bands and two-way insertion use visible row coordinates", () => {
  const row = { top: 100, height: 40 };
  expect([102, 120, 138].map(y => rowPosition(row, y, true))).toEqual(["before", "into", "after"]);
  expect([119, 120].map(y => rowPosition(row, y))).toEqual(["before", "after"]);
});

test("moving in either direction accounts for the removed source", () => {
  expect(reorderIndex(0, 2, false)).toBe(1);
  expect(reorderIndex(0, 2, true)).toBe(2);
  expect(reorderIndex(2, 0, false)).toBe(0);
  expect(reorderIndex(2, 0, true)).toBe(1);
  expect(reorderIndex(1, 1, true)).toBe(1);
  expect(reorderIndex(1, 1, false)).toBe(1);
});

test("tree references exclude files, local list moves and unrelated text", () => {
  expect(isElementDrag(["Files", "text/plain", "text/tonkago-token", "text/tonkago-asset-mime"])).toBe(false);
  for (const kind of ["document", "object", "asset"]) expect(isElementDrag(["text/tonkago-" + kind])).toBe(true);
});
