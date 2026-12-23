import { expect, test } from "bun:test";
import { classifyLink } from "../src/studio/features/documents/contentQuality";

test("distinguish missing anchors, protected targets and unverified URLs", () => {
  const classify = (target: string) => classifyLink(target, "/de/start", new Set(["über"]));
  for (const href of ["", "#", "#missing", "#%ZZ", "document:0", "javascript:void(0)", "file:///tmp/x", "https://", "mailto:missing"]) {
    expect(classify(href)).toBe("invalid");
  }
  expect(classify("#%C3%BCber")).toBe("valid");
  for (const href of ["https://example.org", "/en", "../team", "mailto:info@example.com"]) expect(classify(href)).toBe("unknown");
  for (const href of ["asset:2", "document:3#team"]) expect(classify(href)).toBe("reference");
});
