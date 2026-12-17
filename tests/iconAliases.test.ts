import { describe, expect, it } from "bun:test";

import { resolveIconName } from "../src/studio/ui/Icon";

describe("icon name resolution", () => {
  it("passes real Material Symbols names through unchanged", () => {
    expect(resolveIconName("push_pin")).toBe("push_pin");
    expect(resolveIconName("folder_open")).toBe("folder_open");
    expect(resolveIconName("auto_awesome")).toBe("auto_awesome");
    expect(resolveIconName("visibility_off")).toBe("visibility_off");
  });

  it("maps invented names that would render as raw text", () => {
    // "push_pin_off" is called "keep_off" in Material Symbols; without
    // the alias the ligature falls back to visible text.
    expect(resolveIconName("push_pin_off")).toBe("keep_off");
    expect(resolveIconName("spark")).toBe("auto_awesome");
  });
});
