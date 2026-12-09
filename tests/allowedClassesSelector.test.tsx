import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Class } from "../src/api/types";
import { AllowedClassesSelector, FieldInspector, updateAllowedClasses, updateAllowedKinds, type EditableField } from "../src/studio/features/schema/ClassLayoutEditor";

const classes: Class[] = [
  { id: 1, key: "artikel", name: "Artikel", definition: { fields: [] } },
  { id: 2, key: "produkt", name: "Produkt", definition: { fields: [] } },
];

test("class selector preserves legacy names and shows missing classes", () => {
  const html = renderToStaticMarkup(
    <AllowedClassesSelector classes={classes} value="Artikel, deleted_class" onChange={() => {}} />,
  );
  expect(html).toContain("Artikel");
  expect(html).toContain("Produkt");
  expect(html).toContain("deleted_class (Klasse nicht gefunden)");
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toContain("Keine Auswahl bedeutet: alle Objektklassen sind erlaubt.");
});

test("changing a selection keeps unrelated and unknown existing restrictions", () => {
  expect(updateAllowedClasses("Artikel, deleted_class", ["Artikel", "artikel"], false, "artikel")).toBe("deleted_class");
  expect(updateAllowedClasses("Artikel, deleted_class", ["Artikel", "artikel"], true, "artikel")).toBe("deleted_class, artikel");
});

test.each(["relation", "relations"])("shows collapsed element categories for %s", (type) => {
  const field: EditableField = {
    name: "weitere_relationen", type, required: false, localized: false,
    options: "", allowed_classes: "", allowed: "", allowed_asset_types: "",
    allowed_document_types: "", title: "", title_key: "", tooltip: "", tooltip_key: "", width: "",
  };
  const html = renderToStaticMarkup(
    <FieldInspector field={field} fieldTypes={[]} classes={classes} collectionKeys={[]} onPatch={() => {}} onRemove={() => {}} />,
  );
  expect(html).toContain("Erlaubte Elementarten");
  expect(html).toContain("Objekte erlauben");
  expect(html).toContain("Assets erlauben");
  expect(html).toContain("Seiten und Dokumente erlauben");
  expect(html).not.toContain("Erlaubte Objektklassen");
  expect(html).not.toContain("Erlaubte Asset-Typen");
  expect(html).not.toContain("Erlaubte Seitentypen");
  expect(html.match(/checked=""/g)).toHaveLength(3);
});

test("element selection preserves other types and returns to all when the last is removed", () => {
  expect(updateAllowedKinds("", "asset", false)).toBe("object, document");
  expect(updateAllowedKinds("object, document", "document", false)).toBe("object");
  expect(updateAllowedKinds("object", "object", false)).toBe("");
  expect(updateAllowedKinds("object, document", "asset", true)).toBe("");
});
