import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { AssetTree } from "../src/studio/tree/AssetTree";
import { DocumentTree } from "../src/studio/tree/DocumentTree";
import { ObjectTree } from "../src/studio/tree/ObjectTree";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.page": "Seite",
    "dashboard.object_tree": "Objektbaum",
    "documents.kind_page": "Seite",
    "emaillog.document_ref": "Seite",
    "layout.nav_pages": "Seiten",
    "objects.fallback_title": "Objekt",
    "objects.type_object": "Objekt",
    "properties.for_assets": "Assets",
    "roles.for_assets": "Assets",
    "schema.subtype_pages": "Seiten",
    "tree.kind_page": "Seite",
    "tree.objects_section": "Objektbaum",
    "tree.pages_section": "Seiten",
  },
}));

test("tree sections and virtual roots remain open without a toggle", () => {
  for (const [Tree, title] of [
    [DocumentTree, "Seiten"],
    [ObjectTree, "Objektbaum"],
  ] as const) {
    const html = renderToStaticMarkup(<MemoryRouter><Tree /></MemoryRouter>);
    expect(html).toContain(`<h2 class="sidebar-section-title">${title}</h2>`);
    expect(html).toContain('class="sidebar-section-body"');
    expect(html).toContain('class="tree-label tree-main-label"');
    expect(html).not.toContain('class="tree-toggle"');
    expect(html).not.toContain("aria-expanded");
  }
  // The asset tree intentionally renders no heading row, so the
  // navigation docks at the top of the panel.
  const assetHtml = renderToStaticMarkup(<MemoryRouter><AssetTree /></MemoryRouter>);
  expect(assetHtml).not.toContain('class="sidebar-section-title"');
  expect(assetHtml).toContain('class="sidebar-section-body"');
  expect(assetHtml).toContain('class="tree-label tree-main-label"');
  expect(assetHtml).not.toContain('class="tree-toggle"');
  expect(assetHtml).not.toContain("aria-expanded");
});
