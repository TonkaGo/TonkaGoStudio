import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { editableRules, noRules, ruleDefinition } from "../src/studio/features/schema/fieldRules";
import { completenessOf, ObjectCompleteness } from "../src/studio/features/objects/ObjectCompleteness";

test("rules survive loading and saving, zero included", () => {
  const field = { name: "price", type: "number", min: 0, max: 10.5, completeness: true };
  expect(ruleDefinition("number", editableRules(field))).toEqual({ min: 0, max: 10.5, completeness: true });
  const text = { name: "sku", type: "input", min_length: 2, max_length: 8, pattern: "[A-Z]+" };
  expect(ruleDefinition("input", editableRules(text))).toEqual({ min_length: 2, max_length: 8, pattern: "[A-Z]+" });
});

test("rules of a former field type are not sent", () => {
  expect(ruleDefinition("checkbox", { ...noRules, min: "1", pattern: "a" })).toEqual({});
  expect(ruleDefinition("input", { ...noRules, min: "1", max_length: "5" })).toEqual({ max_length: 5 });
});

test("completeness uses the language, the shared value or the lowest one", () => {
  expect(completenessOf({ de: 100, en: 50 }, "de")).toBe(100);
  expect(completenessOf({ "": 75 }, "de")).toBe(75);
  expect(completenessOf({ de: 100, en: 50 }, "fr")).toBe(50);
  expect(completenessOf(null, "de")).toBeNull();
});

test("the editor lists what is missing with the field labels", () => {
  const html = renderToStaticMarkup(
    <ObjectCompleteness
      labelOf={(field) => `<${field}>`}
      entries={[{ language: "en", filled: 1, total: 3, percent: 33, missing: ["title"], invalid: ["sku"] }]}
    />,
  );
  expect(html).toContain("33 %");
  expect(html).toContain("1/3");
  expect(html).toContain("&lt;title&gt;");
  expect(html).toContain("&lt;sku&gt;");
});

test("the object footer reports every language and starts collapsed", () => {
  const html = renderToStaticMarkup(
    <ObjectCompleteness labelOf={name => name} entries={[
      { language: "de", filled: 2, total: 2, percent: 100, missing: [], invalid: [] },
      { language: "en", filled: 1, total: 2, percent: 50, missing: ["title"], invalid: [] },
    ]} />,
  );
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("DE 100%, EN 50%");
  expect(html).toContain("is-incomplete");
  expect(html).toContain('value="50"');
  expect(renderToStaticMarkup(<ObjectCompleteness labelOf={name => name} entries={[]} />)).toBe("");
});
