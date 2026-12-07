import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

import { AssetTree } from "../src/studio/tree/AssetTree";
import { DocumentTree } from "../src/studio/tree/DocumentTree";
import { ObjectTree } from "../src/studio/tree/ObjectTree";

test("tree sections and virtual roots remain open without a toggle", () => {
  for (const [Tree, title] of [
    [DocumentTree, "Seiten"],
    [AssetTree, "Assets"],
    [ObjectTree, "Objektbaum"],
  ] as const) {
    const html = renderToStaticMarkup(<MemoryRouter><Tree /></MemoryRouter>);
    expect(html).toContain(`<h2 class="sidebar-section-title">${title}</h2>`);
    expect(html).toContain('class="sidebar-section-body"');
    expect(html).toContain('class="tree-label tree-main-label"');
    expect(html).not.toContain('class="tree-toggle"');
    expect(html).not.toContain("aria-expanded");
  }
});
