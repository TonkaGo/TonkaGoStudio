import { expect, test } from "bun:test";
import { parseWysiwygToolbar } from "../src/studio/wysiwyg";

test("validates WYSIWYG toolbar action lists without discarding empty lists", () => {
  expect(parseWysiwygToolbar(["bold", "internalLink"])).toEqual(["bold", "internalLink"]);
  expect(parseWysiwygToolbar([])).toEqual([]);
  expect(() => parseWysiwygToolbar(["bold", "unknown"])).toThrow();
  expect(() => parseWysiwygToolbar("bold")).toThrow();
  expect(() => parseWysiwygToolbar(null)).toThrow();
});
