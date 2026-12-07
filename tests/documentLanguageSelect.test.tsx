import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { DocumentLanguageSelect } from "../src/studio/tabs/DocumentLanguageSelect";

const languages = [
  { code: "en", name: "English", active: true, is_default: true, fallback: null },
  { code: "fr", name: "Français", active: false, is_default: false, fallback: null },
];

test("lists installed languages and preserves an unknown stored value", () => {
  const html = renderToStaticMarkup(
    <DocumentLanguageSelect value="de" languages={languages} loading={false} error={null} onChange={() => {}} onRetry={() => {}} />,
  );
  expect(html).toContain('value="de" selected=""');
  expect(html).toContain("de (nicht installiert)");
  expect(html).toContain("English (en)");
  expect(html).toContain("Français (fr) – inaktiv");
});

test("disables selection and exposes retry after loading fails", () => {
  const html = renderToStaticMarkup(
    <DocumentLanguageSelect value="en" languages={languages} loading={false} error="Testfehler" onChange={() => {}} onRetry={() => {}} />,
  );
  expect(html).toContain("<select disabled");
  expect(html).toContain('role="alert"');
  expect(html).toContain("Testfehler");
  expect(html).toContain("Erneut versuchen");
});
