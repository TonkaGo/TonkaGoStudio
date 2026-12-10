import { expect, test } from "bun:test";

import type { ClassDefinition } from "../src/api/types";
import { buildInheritedOverrides, buildObjectData, removeInheritedOverride } from "../src/studio/features/objects/objectData";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "collections.invalid_data": "Ungültige Feldsammlung.",
    "collections.invalid_entry": "Ungültiger Feldsammlungseintrag.",
    "schema.field": "Feld",
    "schema.kind_collection": "Feldsammlung",
  },
}));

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

test("inherited saves preserve untouched overrides and send only edited values", () => {
  const definition: ClassDefinition = { fields: [
    { name: "title", type: "input", localized: true },
    { name: "image", type: "asset", localized: true },
    { name: "count", type: "number" },
    { name: "active", type: "checkbox" },
  ] };
  const original = { title: { de: "Alt", en: null }, image: { en: 7 }, count: null };
  const result = buildInheritedOverrides(definition, { count: "0", active: "false" }, {
    title: { de: "", en: "inherited" }, image: { de: "", en: "7" },
  }, original, { title: ["de"], image: ["de"], count: [""], active: [""] });
  expect(result).toEqual({ title: { de: "", en: null }, image: { de: null, en: 7 }, count: 0, active: false });
  expect(original).toEqual({ title: { de: "Alt", en: null }, image: { en: 7 }, count: null });
});

test("restoring inheritance removes only the chosen language or whole null override", () => {
  const field = { name: "title", type: "input", localized: true };
  expect(removeInheritedOverride({ title: { de: "", en: null }, other: false }, field, "de"))
    .toEqual({ title: { en: null }, other: false });
  expect(removeInheritedOverride({ title: { de: "" } }, field, "de")).toEqual({});
  expect(removeInheritedOverride({ title: null }, field, "de")).toEqual({});
});

test("saves inherited multi-selects, localized collections and newsletter flags in their field types", () => {
  const definition: ClassDefinition = { fields: [
    { name: "choices", type: "multiselect" },
    { name: "localized_choices", type: "multiselect", localized: true },
    { name: "items", type: "fieldcollection", localized: true },
    { name: "active", type: "newsletteractive" },
    { name: "confirmed", type: "newsletterconfirmed" },
  ] };
  const data = { choices: '["one","two, three"]', active: "false", confirmed: "true" };
  const localized = {
    localized_choices: { de: '["one","two, three"]', en: "[]" },
    items: { de: '[{"type":"spec","data":{"label":"A"}}]', en: "[]" },
  };
  const expected = {
    choices: ["one", "two, three"],
    localized_choices: { de: ["one", "two, three"], en: [] },
    items: { de: [{ type: "spec", data: { label: "A" } }], en: [] },
    active: false,
    confirmed: true,
  };
  expect(buildInheritedOverrides(definition, data, localized, {}, {
    choices: [""], localized_choices: ["de", "en"], items: ["de", "en"], active: [""], confirmed: [""],
  })).toEqual(expected);
  expect(buildObjectData(definition, data, localized)).toEqual(expected);
  expect(() => buildInheritedOverrides(definition, { choices: "{}" }, {}, {}, { choices: [""] })).toThrow();
});
