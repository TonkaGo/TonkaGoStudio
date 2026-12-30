import { describe, expect, it } from "bun:test";
import { blockLimits, moveBlockItem, parseBlockItemIDs } from "../src/studio/features/documents/editableBlock";

describe("repeated block editable", () => {
  it("parses stable item IDs and rejects malformed or duplicate data", () => {
    expect(parseBlockItemIDs('{"items":["first","b123"]}')).toEqual(["first", "b123"]);
    for (const raw of [
      "{}",
      '{"items":["same","same"]}',
      '{"items":["not.valid"]}',
      '{"items":[],"extra":true}',
    ]) {
      expect(() => parseBlockItemIDs(raw)).toThrow();
    }
  });

  it("moves items without changing their stable IDs", () => {
    expect(moveBlockItem(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveBlockItem(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveBlockItem(["a"], "a", -1)).toEqual(["a"]);
  });
});

it("keeps existing IDs above 50 and respects optional boundaries", () => {
  const items = Array.from({length: 75}, (_, index) => "b" + index);
  expect(parseBlockItemIDs(JSON.stringify({items}))).toEqual(items);
  expect(blockLimits(75)).toEqual({add: true, remove: true, valid: true});
  expect(blockLimits(75, 2, 5)).toEqual({add: false, remove: true, valid: false});
  expect(blockLimits(2, 2, 5)).toEqual({add: true, remove: false, valid: true});
  expect(blockLimits(5, 2, 5)).toEqual({add: false, remove: true, valid: true});
  expect(blockLimits(0, 1).valid).toBe(false);
});
