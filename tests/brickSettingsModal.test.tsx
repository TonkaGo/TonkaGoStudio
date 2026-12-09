import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BrickSettingsModal } from "../src/studio/features/documents/BrickSettingsModal";

test("shows gallery settings and a selected thumbnail", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Galerie" settings={[
    { name: "folder_id", type: "asset_folder", label: "Bilderordner" },
    { name: "color", type: "select", label: "Hintergrund", options: [{ value: "dark", label: "Dunkel" }] },
    { name: "thumbnail", type: "thumbnail", label: "Thumbnail" },
  ]} data={{ folder_id: "10", color: "dark", thumbnail: "hero" }}
  thumbnailNames={["thumb", "hero"]} thumbnailError={null} onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("Asset-Ordner #10");
  expect(html).toContain('value="dark" selected');
  expect(html).toContain('value="hero" selected');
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