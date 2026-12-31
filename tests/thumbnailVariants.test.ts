import { expect, test } from "bun:test";
import { freeBreakpoint, variantIcon, variantLabel } from "../src/studio/features/thumbnails/ThumbnailParts";
import { variantSize } from "../src/studio/features/thumbnails/VideoThumbnailsTab";

test("a new video variant always has both sides", () => {
  expect(variantSize(1280, 720)).toEqual({ width: 640, height: 360 });
  expect(variantSize(1280, 0)).toEqual({ width: 640, height: 360 });
  expect(variantSize(0, 720)).toEqual({ width: 640, height: 360 });
  expect(variantSize(0, 0)).toEqual({ width: 640, height: 360 });
});

test("a custom variant takes the first free breakpoint", () => {
  expect(freeBreakpoint([])).toBe("(max-width: 480px)");
  expect(freeBreakpoint(["(max-width: 480px)", "(max-width: 580px)"])).toBe("(max-width: 680px)");
});

test("variants are named after their media query", () => {
  const t = (key: string, params?: Record<string, string | number>) => `${key} ${params?.number}`;
  expect(variantLabel(t, "(max-width: 600px)", 0)).toBe("≤ 600px");
  expect(variantLabel(t, "(min-width: 75em)", 0)).toBe("≥ 75em");
  expect(variantLabel(t, " ", 1)).toBe("thumbnails.variant_number 2");
  expect(variantIcon("(max-width: 900px)")).toBe("tablet");
});
