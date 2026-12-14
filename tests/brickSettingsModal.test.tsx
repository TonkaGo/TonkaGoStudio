import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BrickSettingsModal } from "../src/studio/features/documents/BrickSettingsModal";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "assets.type_folder": "Ordner",
    "assets.type_images": "Bilder",
    "bricks.choose_folder": "Ordner auswählen",
    "bricks.unavailable": "(nicht mehr verfügbar)",
    "common.name": "Name",
    "fields.group_select": "Auswahl",
    "link.target": "Ziel",
    "objects.type_folder": "Ordner",
    "properties.type_select": "Auswahl",
    "tree.kind_folder": "Ordner",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "bricks.settings_title": "Block-Einstellungen: {label}",
    "bricks.asset_folder_label": "Asset-Ordner #{name}",
    "bricks.no_selection": "— Keine Auswahl —",
    "bricks.unavailable": "(nicht mehr verfügbar)",
    "bricks.preview_after_save_hint": "Die Seitenvorschau aktualisiert sich nach dem Speichern des Dokuments.",
    "bricks.invalid_saved_selection": "Eine gespeicherte Auswahl ist nicht mehr verfügbar. Bitte korrigieren.",
    "bricks.invalid_settings": "Ungültige Einstellungen: {fields}. Bitte korrigieren.",
    "bricks.no_element_selected": "Kein Element ausgewählt",
    "bricks.no_folder_selected": "Kein Ordner ausgewählt",
    "bricks.choose_folder": "Ordner auswählen",
    "bricks.choose_asset_folder": "Asset-Ordner auswählen",
    "bricks.unknown_setting_type": "Unbekannter Einstellungstyp:",
    "selector.pick_element": "Element auswählen",
    "thumbnails.loading": "Thumbnails werden geladen …",
    "thumbnails.load_failed": "Thumbnails konnten nicht geladen werden:",
    "common.close": "Schließen",
    "common.remove": "Entfernen",
    "common.cancel": "Abbrechen",
    "common.apply": "Übernehmen",
    "common.delete": "Löschen",
    "common.save": "Speichern",
  },
}));

test("shows gallery settings and a selected thumbnail", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Galerie" settings={[
    { name: "folder_id", type: "asset_folder", label: "Bilderordner" },
    { name: "color", type: "select", label: "Hintergrund", options: [{ value: "dark", label: "Dunkel" }] },
    { name: "thumbnail", type: "thumbnail", label: "Thumbnail" },
  ]} data={{ folder_id: "10", color: "dark", thumbnail: "hero" }}
  thumbnailNames={["thumb", "hero"]} thumbnailError={null} onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("Asset-Ordner #10");
  expect(html).toContain("studio-select-trigger");
  expect(html).toContain("Dunkel");
  expect(html).toContain("hero");
  expect(html).toContain("Ordner auswählen");
});

test("shows a removed thumbnail without silently discarding it", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Galerie" settings={[
    { name: "thumbnail", type: "thumbnail" },
  ]} data={{ thumbnail: "old" }} thumbnailNames={["thumb"]} thumbnailError={null} onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("old (nicht mehr verfügbar)");
  expect(html).toContain("Eine gespeicherte Auswahl ist nicht mehr verfügbar");
  expect(html).toContain("disabled");
});

test("prevents applying settings when thumbnails cannot be loaded", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Bild" settings={[
    { name: "thumbnail", type: "thumbnail" },
  ]} data={{}} thumbnailNames={null} thumbnailError="Netzwerkfehler" onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("Netzwerkfehler");
  expect(html).toContain("disabled");
});

test("preserves valid element selections and blocks malformed stored values", () => {
  const settings = [{ name: "target", type: "element", label: "Ziel" }];
  const render = (data: Record<string, unknown>) => renderToStaticMarkup(
    <BrickSettingsModal label="Test" settings={settings} data={data} thumbnailNames={[]} thumbnailError={null}
      onApply={() => {}} onClose={() => {}} />,
  );
  expect(render({ target: { type: "asset", id: 12 } })).toContain("asset #12");
  const invalid = render({ target: { type: "asset", id: "12" } });
  expect(invalid).toContain("Ungültige Einstellungen: target");
  expect(invalid).toContain("disabled");
});