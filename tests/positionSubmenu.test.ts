import { expect, test } from "bun:test";
import { positionSubmenu } from "../src/studio/ui/positionSubmenu";

test("footer submenus open beside the trigger and flip at the right edge", () => {
  expect(positionSubmenu({ left: 100, right: 300, bottom: 600 }, 272, 190, 960, 700))
    .toEqual({ left: 298, top: 410, flipped: false });
  expect(positionSubmenu({ left: 750, right: 940, bottom: 110 }, 272, 190, 960, 700))
    .toEqual({ left: 480, top: 8, flipped: true });
  expect(positionSubmenu({ left: 80, right: 260, bottom: 490 }, 272, 200, 320, 480))
    .toMatchObject({ left: 8, top: 272 });
});
