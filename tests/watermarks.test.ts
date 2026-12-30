import { expect, test } from "bun:test";
import { addThumbnailStep } from "../src/studio/features/thumbnails/ThumbnailsTab";

test("the watermark stays last when adding or resizing steps", () => {
  const initial = addThumbnailStep([], "watermark", 400, 300);
  const withResize = addThumbnailStep(initial, "contain", 400, 300);
  expect(withResize.map(step => step.type)).toEqual(["contain", "watermark"]);
  expect(withResize[1]).toMatchObject({ position: "bottom-right", opacity: 75, size: 22 });
  expect(addThumbnailStep(withResize, "watermark", 400, 300)).toEqual(withResize);
  expect(initial).toHaveLength(1);
});
