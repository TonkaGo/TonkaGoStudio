import { expect, test } from "bun:test";
import { revealSection } from "../src/studio/ui/revealSection";

function afterReveal(left: number) {
  const strip = {
    scrollWidth: 900, clientWidth: 300, scrollLeft: 200,
    getBoundingClientRect: () => ({ left: 50, right: 350 }),
  };
  revealSection({
    parentElement: strip,
    getBoundingClientRect: () => ({ left, right: left + 100 }),
  } as unknown as HTMLElement);
  return strip.scrollLeft;
}

test("keeps visible sections in place", () => {
  expect(afterReveal(50)).toBe(200);
  expect(afterReveal(250)).toBe(200);
});

test("centres clipped sections at either end", () => {
  expect(afterReveal(10)).toBe(60);
  expect(afterReveal(300)).toBe(350);
});
