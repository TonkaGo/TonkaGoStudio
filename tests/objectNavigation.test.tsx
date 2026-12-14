import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { ObjectTab } from "../src/studio/features/objects/ObjectTab";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.edit": "Bearbeiten",
    "documents.version": "Version",
    "documents.versions": "Versionen",
    "extras.details_aria": "Elementdetails",
    "extras.properties": "Eigenschaften",
    "extras.property_key": "Schlüssel",
    "objects.fallback_title": "Objekt",
    "objects.key": "Schlüssel",
    "objects.new_node": "Neuer Knoten",
    "objects.sections": "Objektbereiche",
    "objects.type_object": "Objekt",
    "recyclebin.element": "Element",
    "schema.tab": "Tab",
    "thumbnails.media_new": "Neu",
    "translations.add_button": "Neu",
    "translations.key": "Schlüssel",
    "workflow.title": "Workflow",
  },
}));

test("existing objects have the shared section navigation", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter><ObjectTab objectId={2} /></MemoryRouter>,
  );

  expect(html).toContain('aria-label="Objektbereiche"');
  expect(html).toContain('aria-label="Bearbeiten"');
  expect(html).toContain('aria-label="Versionen"');
  expect(html).toContain('aria-label="Eigenschaften"');
  expect(html).not.toContain('aria-label="Workflow"');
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
