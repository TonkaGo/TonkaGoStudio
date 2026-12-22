import { expect, test } from "bun:test";

import { cropForAspect, moveRect, resizeRect, scaleRect } from "../src/studio/ui/cropGeometry";

const center = { x: 0, y: 0 };

test("a square crop of a landscape photo is centred and stays square", () => {
  const largest = cropForAspect(1, 1600, 800, center);
  expect(largest).toEqual({ x: 25, y: 0, w: 50, h: 100 });
  const half = scaleRect(largest, largest, 50);
  expect(half).toEqual({ x: 37.5, y: 25, w: 25, h: 50 });
  expect((half.w * 1600) / (half.h * 800)).toBe(1);
});

test("the crop never leaves the image", () => {
  const rect = { x: 40, y: 40, w: 20, h: 20 };
  expect(moveRect(rect, 500, -500)).toEqual({ x: 80, y: 0, w: 20, h: 20 });
  expect(resizeRect(rect, "se", { x: 100, y: 100 }, 2)).toEqual({ x: 40, y: 40, w: 60, h: 30 });
  expect(resizeRect(rect, "nw", { x: 0, y: 0 }, 1)).toEqual({ x: 0, y: 0, w: 60, h: 60 });
  expect(resizeRect(rect, "se", { x: 40, y: 40 }, 1, 10).w).toBe(10);
});
