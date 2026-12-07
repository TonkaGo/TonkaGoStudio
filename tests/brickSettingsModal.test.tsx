import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BrickSettingsModal } from "../src/studio/tabs/BrickSettingsModal";

test("shows configured choices and the selected folder without changing old values", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Galerie" settings={[
    { name: "folder_id", type: "asset_folder", label: "Bilderordner" },
    { name: "color", type: "select", label: "Hintergrund", options: [{ value: "dark", label: "Dunkel" }] },
  ]} data={{ folder_id: "10", color: "dark" }} onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("Asset-Ordner #10");
  expect(html).toContain('value="dark" selected');
  expect(html).toContain("Ordner auswählen");
});

test("shows a removed choice rather than silently discarding it", () => {
  const html = renderToStaticMarkup(<BrickSettingsModal label="Galerie" settings={[
    { name: "color", type: "select", options: [{ value: "light", label: "Hell" }] },
  ]} data={{ color: "old" }} onApply={() => {}} onClose={() => {}} />);
  expect(html).toContain("old (nicht mehr verfügbar)");
  expect(html).toContain("Eine gespeicherte Auswahl ist nicht mehr verfügbar");
  expect(html).toContain("disabled");
});
