import { expect, test } from "bun:test";
import { dropSlot, edgeSpeed } from "../src/studio/features/documents/brickDrop";

test("drop indicator chooses the slot before, between and after bricks", () => {
  const rects = [{ top: 10, height: 80 }, { top: 120, height: 200 }];
  expect([0, 49, 50, 108, 219, 220, 400].map((y) => dropSlot(rects, y))).toEqual([0, 0, 1, 1, 1, 2, 2]);
  expect(dropSlot([], 10)).toBe(0);
});

test("edge scrolling accelerates in either direction and stops in the middle", () => {
  expect(edgeSpeed(0, 800)).toBeLessThan(edgeSpeed(55, 800));
  expect(edgeSpeed(400, 800)).toBe(0);
  expect(edgeSpeed(795, 800)).toBeGreaterThan(edgeSpeed(750, 800));
});
