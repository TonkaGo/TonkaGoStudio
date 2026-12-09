import { expect, test } from "bun:test";

import type { ClassDefinition } from "../src/api/types";
import { buildObjectData } from "../src/studio/features/objects/objectData";

test("keeps every localized value while building an object save payload", () => {
  const definition: ClassDefinition = {
    fields: [
      { name: "title", type: "input", localized: true },
      { name: "sku", type: "input" },
    ],
  };
  const localizedData = {
    title: { de: "Buch", en: "Book" },
  };

  expect(buildObjectData(definition, { sku: "BK-01" }, localizedData)).toEqual({
    title: { de: "Buch", en: "Book" },
    sku: "BK-01",
  });
});

test("keeps legacy and typed relations, including localized values", () => {
    const definition: ClassDefinition = {
      fields: [
        { name: "legacy", type: "relation" },
        { name: "links", type: "relations" },
        { name: "translated", type: "relation", localized: true },
      ],
    };
    expect(buildObjectData(definition, {
      legacy: "5",
      links: '[5,{"type":"asset","id":9},{"type":"document","id":2}]',
    }, {
      translated: { de: '{"type":"document","id":2}', en: "5", fr: "" },
    })).toEqual({
      legacy: 5,
      links: [5, { type: "asset", id: 9 }, { type: "document", id: 2 }],
      translated: { de: { type: "document", id: 2 }, en: 5 },
    });
});

test("does not silently replace malformed relation data", () => {
    expect(() => buildObjectData({ fields: [{ name: "link", type: "relation" }] }, { link: "{invalid" }, {})).toThrow();
});

test("does not silently discard malformed field collections", () => {
  const definition = { fields: [{ name: "items", type: "fieldcollection" }] };
  expect(() => buildObjectData(definition, { items: "{" }, {})).toThrow();
  expect(() => buildObjectData(definition, { items: "{}" }, {})).toThrow("Ungültige Feldsammlung.");
  expect(() => buildObjectData(definition, { items: '[{"type":"item","data":[]}]' }, {})).toThrow("Ungültiger Feldsammlungseintrag.");
});
