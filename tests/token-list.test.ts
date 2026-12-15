import { describe, expect, test } from "bun:test";

import { moveToken } from "../src/studio/ui/tokenList";

describe("moveToken", () => {
  test("moves an entry forward and backward", () => {
    expect(moveToken(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveToken(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveToken(["a", "b", "c"], 1, 2)).toEqual(["a", "c", "b"]);
  });

  test("keeps the list untouched for no-op moves", () => {
    const list = ["a", "b"];
    expect(moveToken(list, 0, 0)).toBe(list);
    expect(moveToken(list, -1, 1)).toBe(list);
    expect(moveToken(list, 0, 5)).toBe(list);
  });

  test("does not mutate the input", () => {
    const list = [1, 2, 3];
    moveToken(list, 0, 2);
    expect(list).toEqual([1, 2, 3]);
  });
});
