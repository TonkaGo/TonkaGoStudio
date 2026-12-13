import { describe, expect, it } from "bun:test";

import { isValidJumpID } from "../src/studio/ui/ElementIdJump";

describe("element ID jump validation", () => {
  it("accepts a different positive integer ID", () => {
    expect(isValidJumpID("42", 7)).toBe(42);
    expect(isValidJumpID("1", 7)).toBe(1);
  });

  it("rejects the current ID, zero, negatives and non-numbers", () => {
    expect(isValidJumpID("7", 7)).toBeNull();
    expect(isValidJumpID("0", 7)).toBeNull();
    expect(isValidJumpID("-3", 7)).toBeNull();
    expect(isValidJumpID("", 7)).toBeNull();
    expect(isValidJumpID("abc", 7)).toBeNull();
    expect(isValidJumpID("4.5", 7)).toBeNull();
  });
});
