import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { Class } from "../src/api/types";
import { AllowedClassesSelector, FieldInspector, updateAllowedClasses, updateAllowedKinds, type EditableField } from "../src/studio/features/schema/ClassLayoutEditor";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "assets.linked_objects": "Objekte",
    "assets.type_documents": "Dokumente",
    "common.kind": "Art",
    "common.page": "Seite",
    "common.type": "Typ",
    "documents.kind_page": "Seite",
    "emaillog.document": "Dokument",
    "emaillog.document_ref": "Seite",
    "fields.group_select": "Auswahl",
    "layout.nav_objects": "Objekte",
    "layout.nav_pages": "Seiten",
    "link.css_class": "Klasse",
    "objects.class_column": "Klasse",
    "objects.class_label": "Klasse",
    "objects.fallback_title": "Objekt",
    "objects.grid_title": "Objekte",
    "objects.type_object": "Objekt",
    "properties.for_assets": "Assets",
    "properties.for_documents": "Dokumente",
    "properties.for_objects": "Objekte",
    "schema.kind_pages": "Seiten und Dokumente",
    "properties.type_select": "Auswahl",
    "recyclebin.element": "Element",
    "roles.for_assets": "Assets",
    "roles.for_documents": "Dokumente",
    "roles.for_objects": "Objekte",
    "schema.allowed_asset_types": "Erlaubte Asset-Typen",
    "schema.allowed_classes": "Erlaubte Objektklassen",
    "schema.allowed_kinds": "Erlaubte Elementarten",
    "schema.allowed_page_types": "Erlaubte Seitentypen",
    "schema.class_not_found": "(Klasse nicht gefunden)",
    "schema.classes_no_restriction_hint": "Keine Auswahl bedeutet: alle Objektklassen sind erlaubt.",
    "schema.kind_class": "Klasse",
    "schema.subtype_documents": "Dokumente",
    "schema.subtype_pages": "Seiten",
    "settings.kind_documents": "Dokumente",
    "settings.kind_objects": "Objekte",
    "tree.kind_page": "Seite",
    "tree.objects_title": "Objekte",
    "tree.pages_section": "Seiten",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "schema.field_settings": "Feldeinstellungen",
    "schema.field_name": "Feldname",
    "schema.required": "Pflichtfeld",
    "schema.kinds_hint": "Elementart auswählen und für ihre Untertypen aufklappen. Ohne Einschränkung sind alle erlaubt.",
    "schema.existing_refs_hint": "Bestehende Referenzen werden beim Ändern der Einschränkungen noch nicht geprüft.",
    "schema.allow_kind": "{label} erlauben",
    "schema.label_fallback": "Label (Fallback)",
    "schema.label_key": "Label-Übersetzungsschlüssel",
    "schema.title_key_example": "z. B. artikel.titel",
    "schema.hint_fallback": "Hinweis (Fallback)",
    "schema.hint_key": "Hinweis-Übersetzungsschlüssel",
    "schema.tooltip_key_example": "z. B. artikel.titel.hinweis",
    "schema.field_width": "Feldbreite",
    "schema.width_full": "Voll",
    "schema.width_half": "Halb",
    "schema.width_third": "Drittel",
    "schema.delete_field": "Feld löschen",
    "schema.select_options": "Auswahloptionen",
    "collections.options_label": "Feldsammlungen",
    "collections.keys_placeholder": "Feldsammlungs-Keys",
    "schema.options_placeholder": "Werte, durch Komma getrennt",
  },
}));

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
