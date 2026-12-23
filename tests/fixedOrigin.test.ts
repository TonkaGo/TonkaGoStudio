import { describe, expect, test } from "bun:test";

import { fixedOrigin } from "../src/studio/ui/fixedOrigin";

const element = (left: string, top: string, rect: { left: number; top: number }) =>
  ({ style: { left, top }, getBoundingClientRect: () => rect }) as unknown as HTMLElement;

describe("fixedOrigin", () => {
  test("is the window without a filtered parent", () => {
    expect(fixedOrigin(element("120px", "40px", { left: 120, top: 40 }))).toEqual({ left: 0, top: 0 });
  });
  test("is the corner of the filtered parent", () => {
    expect(fixedOrigin(element("0px", "0px", { left: 344, top: 32 }))).toEqual({ left: 344, top: 32 });
  });
  test("works before the first render", () => {
    expect(fixedOrigin(null)).toEqual({ left: 0, top: 0 });
  });
});
