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
    // Neither "push_pin_off" nor "spark" exists in Material Symbols;
    // without the alias the ligature falls back to visible text
    // (the tell-tale "_off"/"spark" the user sees in the rail).
    expect(resolveIconName("push_pin_off")).toBe("push_pin");
    expect(resolveIconName("spark")).toBe("auto_awesome");
  });
});
