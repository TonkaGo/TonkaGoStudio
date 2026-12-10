import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ClassLayoutEditor } from "../src/studio/features/schema/ClassLayoutEditor";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.name": "Name",
    "common.type": "Typ",
    "objects.fallback_title": "Objekt",
    "objects.type_object": "Objekt",
    "schema.allow_inheritance": "Objektvererbung erlauben",
  },
}));

test("class inheritance setting is displayed only when provided", () => {
  const props = {
    className: "Product", classKey: "product", groupName: "",
    fields: [], fieldTypes: [], classes: [], collectionKeys: [], layout: [],
    onClassChange: () => {}, onChange: () => {}, onAddField: () => "", onPatchField: () => {}, onRemoveField: () => {},
  };
  const enabled = renderToStaticMarkup(<ClassLayoutEditor {...props} allowInheritance onAllowInheritanceChange={() => {}} />);
  expect(enabled).toContain("Objektvererbung erlauben");
  expect(enabled).toContain('type="checkbox"');
  expect(enabled).toContain('checked=""');
  expect(renderToStaticMarkup(<ClassLayoutEditor {...props} />)).not.toContain("Objektvererbung erlauben");
});
