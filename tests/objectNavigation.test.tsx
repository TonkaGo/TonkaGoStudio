import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { ObjectTab } from "../src/studio/features/objects/ObjectTab";

test("existing objects have the shared section navigation", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter><ObjectTab objectId={2} /></MemoryRouter>,
  );

  expect(html).toContain('aria-label="Objektbereiche"');
  expect(html).toContain('aria-label="Bearbeiten"');
  expect(html).toContain('aria-label="Versionen"');
  expect(html).toContain('aria-label="Eigenschaften"');
  expect(html).toContain('aria-label="Workflow"');
  expect(html).not.toContain('aria-label="Elementdetails"');
  expect(html).not.toContain("Schlüssel");
});

test("new objects open directly in the editor", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter><ObjectTab objectId={0} /></MemoryRouter>,
  );

  expect(html).not.toContain('aria-label="Objektbereiche"');
  expect(html).toContain("Neuer Knoten");
  expect(html).toContain("Schlüssel");
});
