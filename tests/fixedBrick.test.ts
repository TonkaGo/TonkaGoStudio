import { expect, test } from "bun:test";

import { withFixedBrick } from "../src/studio/features/documents/fixedBrick";

const fixed = { id: "new", type: "headline", data: {} };

test("an area without a fixed brick stays as it is", () => {
  const bricks = [{ id: "a", type: "text", data: {} }];
  expect(withFixedBrick(bricks, undefined)).toBe(bricks);
});

test("a fixed brick that was never edited joins the stored ones", () => {
  expect(withFixedBrick([], fixed)).toEqual([fixed]);
  const earlier = { id: "a", type: "text", data: { text: "kept" } };
  expect(withFixedBrick([earlier], fixed)).toEqual([earlier, fixed]);
});

test("the stored brick of the type is used", () => {
  const stored = [{ id: "a", type: "headline", data: { text: "Hello" } }];
  expect(withFixedBrick(stored, fixed)).toBe(stored);
});
