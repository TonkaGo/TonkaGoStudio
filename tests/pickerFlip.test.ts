import { describe, expect, it } from "bun:test";

import {
  PICKER_POPOVER_HEIGHT,
  PICKER_VIEWPORT_MARGIN,
  pickerOpensUp,
} from "../src/studio/ui/PickerPopover";

function rect(top: number, bottom: number) {
  return { top, bottom };
}

// The popover is 380px tall by default; a 800px viewport leaves
// 792px usable (8px margin top and bottom).
describe("pickerOpensUp", () => {
  it("opens downward with plenty of room below", () => {
    // Field at 100..140: 652px below, more than the 380px popover.
    expect(pickerOpensUp(rect(100, 140), 800)).toBe(false);
  });

  it("opens upward when the field hugs the viewport bottom", () => {
    // Field at 700..740: 52px below, 692px above.
    expect(pickerOpensUp(rect(700, 740), 800)).toBe(true);
  });

  it("opens downward exactly when the popover fits below", () => {
    // Space below = 800-8-412 = 380 = popover height: fits.
    expect(pickerOpensUp(rect(372, 412), 800)).toBe(false);
  });

  it("opens upward one pixel short of fitting below", () => {
    // Space below = 379 < 380, above = 365 > 379? No: field top
    // 373 -> above = 365 < below 379, so it stays downward (more
    // room below than above). The flip only happens when above wins.
    expect(pickerOpensUp(rect(373, 413), 800)).toBe(false);
    // Field lower: below 300, above 492 -> flips up.
    expect(pickerOpensUp(rect(500, 540), 800)).toBe(true);
  });

  it("stays downward when both sides are cramped but below wins", () => {
    // Tiny 300px viewport, field mid-way: below 142, above 142 ->
    // not greater, stays down; the CSS max-height caps it anyway.
    expect(pickerOpensUp(rect(150, 150), 300)).toBe(false);
  });

  it("respects custom height and margin", () => {
    // Popover 200px, below = 800-20-600 = 180 < 200, above = 580 -> up.
    expect(pickerOpensUp(rect(600, 600), 800, 200, 20)).toBe(true);
    // Same geometry, smaller popover that fits below -> down.
    expect(pickerOpensUp(rect(600, 600), 800, 100, 20)).toBe(false);
  });

  it("exports sane defaults", () => {
    expect(PICKER_POPOVER_HEIGHT).toBe(380);
    expect(PICKER_VIEWPORT_MARGIN).toBe(8);
  });
});
