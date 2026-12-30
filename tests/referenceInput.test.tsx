import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ReferenceInput, resolveReference } from "../src/studio/ui/ReferenceInput";
import { CollectionEditor } from "../src/studio/features/objects/FieldInput";
import { useI18nStore } from "../src/studio/i18n";


// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "link.rel": "Relation",
    "schema.tab": "Tab",
    "selector.invalid_saved_relation": "Ungültige gespeicherte Relation.",
  },
}));

test("shows both legacy and typed references without discarding them", () => {
  const html = renderToStaticMarkup(<ReferenceInput
    field={{ name: "links", type: "relations" }}
    value={'[3,{"type":"asset","id":3},{"type":"document","id":4}]'}
    onChange={() => {}}
  />);
  expect(html).toContain("Object reference #3");
  expect(html).toContain("Asset reference #3");
  expect(html).toContain("Document reference #4");
});

test("reports invalid stored references rather than treating them as empty", () => {
  const html = renderToStaticMarkup(<ReferenceInput
    field={{ name: "link", type: "relation" }}
    value={'{"type":"invalid","id":1}'}
    onChange={() => {}}
  />);
  expect(html).toContain("Ungültige gespeicherte Relation.");
  expect(html).toContain("disabled");
});

test("asset fields interpret legacy numeric IDs as assets", () => {
  const html = renderToStaticMarkup(<ReferenceInput
    field={{ name: "images", type: "assets", allowed: ["image"] }}
    value="[2,3]"
    onChange={() => {}}
  />);
  expect(html).toContain("Asset reference #2");
  expect(html).toContain("Asset reference #3");
});

test("localized collection references show the selected language", () => {
  const html = renderToStaticMarkup(<CollectionEditor
    entries={[{ type: "links", data: { image: { de: 2, en: 3 } } }]}
    allowedKeys={["links"]}
    collections={[{ key: "links", title: "Links", updated_at: "", fields: { fields: [
      { name: "image", type: "asset", localized: true },
    ] } }]}
    language="en"
    onChange={() => {}}
  />);
  expect(html).toContain("image (EN)");
  expect(html).toContain("Asset reference #3");
  expect(html).not.toContain("Asset reference #2");
});

for (const kind of ["document", "asset", "object"] as const) {
  test(kind + " workspace uses the matching drop target, picker and editable path without a hint", () => {
    const html = renderToStaticMarkup(
      <ReferenceInput editablePath fixedKind={kind} value="/example/path" onChange={() => {}} />,
    );
    expect(html).toContain('data-reference-drop="' + kind + '"');
    expect(html).toContain('value="/example/path"');
    expect(html).toContain('class="reference-input-pick"');
    expect(html).not.toContain("Or drag an element from the tree here.");
    expect(html).not.toContain('role="alert"');
  });
}

test("a reference limited to folders refuses other objects", async () => {
  const original = globalThis.fetch;
  const answer = (type: string) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ object: { id: 7, type, path: "/requests" } }), {
      status: 200, headers: { "Content-Type": "application/json" },
    })) as unknown as typeof fetch;
  };
  try {
    answer("folder");
    expect(await resolveReference({ type: "object", id: 7 }, undefined, ["folder"])).toBe("/requests");
    answer("object");
    await expect(resolveReference({ type: "object", id: 7 }, undefined, ["folder"])).rejects.toThrow();
    expect(await resolveReference({ type: "object", id: 7 })).toBe("/requests");
  } finally {
    globalThis.fetch = original;
  }
});
