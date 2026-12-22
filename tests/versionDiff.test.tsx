import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { compareValues, diffWords, documentValues, objectValues, plainText } from "../src/studio/features/versions/versionDiff";
import { VersionCompareTable } from "../src/studio/features/versions/VersionCompareTable";

const side = (parts: ReturnType<typeof diffWords>, kind: "removed" | "added") =>
  parts.filter((part) => part.kind === "same" || part.kind === kind).map((part) => part.text).join("");

test("word differences rebuild both texts", () => {
  const cases = [
    ["", ""], ["", "new"], ["old", ""], ["a b c", "a b c"], ["a b c d", "a x c d"],
    ["the quick brown fox", "the brown quick fox jumps"], ["one\ntwo", "one\nthree\ntwo"],
  ];
  for (const [before, after] of cases) {
    const parts = diffWords(before, after);
    expect(side(parts, "removed")).toBe(before);
    expect(side(parts, "added")).toBe(after);
  }
  expect(diffWords("Our small team", "Our great team")).toEqual([
    { kind: "same", text: "Our " }, { kind: "removed", text: "small" }, { kind: "added", text: "great" }, { kind: "same", text: " team" },
  ]);
});

test("very long texts stay fast", () => {
  const before = Array.from({ length: 20000 }, (_, i) => `a${i}`).join(" ");
  const after = Array.from({ length: 20000 }, (_, i) => `b${i}`).join(" ");
  const start = performance.now();
  const parts = diffWords(before, after);
  expect(side(parts, "removed")).toBe(before);
  expect(side(parts, "added")).toBe(after);
  expect(performance.now() - start).toBeLessThan(1000);
});

test("markup is removed and entities are readable", () => {
  expect(plainText("<p>Fish &amp; <b>chips</b></p><p>&#8364; 5&nbsp;only</p>")).toBe("Fish & chips\n€ 5 only");
  expect(plainText("3 < 5 and 7 > 6")).toBe("3 < 5 and 7 > 6");
  expect(plainText("<p>&#99999999;</p>")).toBe("&#99999999;");
});

test("fields follow the class and languages have their own row", () => {
  const fields = [{ name: "title", type: "input", title: "Title", localized: true }, { name: "price", type: "numeric" }];
  const before = objectValues({ price: 5, title: { de: "Tasse", en: "Cup" }, old: "x" }, fields);
  const after = objectValues({ price: 6, title: { de: "Tasse", en: "Mug" } }, fields);
  expect(before.map((row) => row.label)).toEqual(["Title (de)", "Title (en)", "price", "old"]);
  expect(compareValues(before, after).map((row) => [row.label, row.changed])).toEqual([
    ["Title (de)", false], ["Title (en)", true], ["price", true], ["old", true],
  ]);
});

test("changed formatting is reported although the words are equal", () => {
  const before = documentValues([{ name: "text", data: { html: "<p>Hello</p>" } }]);
  const after = documentValues([{ name: "text", data: { html: "<p><b>Hello</b></p>" } }]);
  expect(compareValues(before, after)).toMatchObject([{ label: "text", changed: true, hiddenChange: true }]);
});

test("the table escapes content and marks changes", () => {
  const html = renderToStaticMarkup(
    <VersionCompareTable before={documentValues([{ name: "a", data: "old <script" }, { name: "b", data: "same" }])}
      after={documentValues([{ name: "a", data: "new <script" }, { name: "b", data: "same" }])} beforeLabel="1" afterLabel="2" />,
  );
  expect(html).toContain("<del>old</del>");
  expect(html).toContain("<ins>new</ins>");
  expect(html).toContain("&lt;script");
  expect(html).not.toContain("same</");
});

test("changed link and image targets stay visible", () => {
  const link = (href: string) => `<p>Read <a class="x" href="${href}">more</a> now</p>`;
  expect(plainText(link("https://a.example"))).toBe("Read more (https://a.example) now");
  expect(plainText("<a href='/x' data-ref=\"document:4\">x")).toBe("x (/x, document:4)");
  expect(plainText('<img alt="Lake" src="/a.jpg">')).toBe("(/a.jpg)");
  expect(plainText('<a href="https://a.example/?>x">more</a>')).toContain("https://a.example/?");
  const row = (raw: string) => [{ key: "text", label: "Text", raw, text: plainText(raw) }];
  const [changed] = compareValues(row(link("https://a.example")), row(link("https://evil.example")));
  expect(changed.hiddenChange).toBe(false);
  expect(changed.parts.filter((part) => part.kind === "added").map((part) => part.text).join("")).toContain("evil.example");
});

test("hostile text is read in linear time", () => {
  const started = performance.now();
  for (const text of ["<a".repeat(1_000_000), "<".repeat(1_000_000) + ">", "&#".repeat(1_000_000), "<a href=" + " ".repeat(1_000_000) + ">"]) plainText(text);
  expect(performance.now() - started).toBeLessThan(1500);
  expect(plainText("1 < 2 and 3 > 2")).toBe("1 < 2 and 3 > 2");
});
