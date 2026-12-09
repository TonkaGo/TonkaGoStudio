import { describe, expect, it } from "bun:test";
import { moveBlockItem, parseBlockItemIDs } from "../src/studio/features/documents/editableBlock";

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
