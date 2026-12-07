import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { BrickAssetListModal } from "../src/studio/tabs/BrickAssetListModal";

test("shows existing array and legacy comma-separated asset lists in order", () => {
  for (const value of [["7", 9], "7, 9"]) {
    const html = renderToStaticMarkup(<BrickAssetListModal label="Bilder" value={value}
      imagesOnly folderActive onApply={() => {}} onClose={() => {}} />);
    expect(html).toContain("asset: #7");
    expect(html).toContain("asset: #9");
    expect(html.indexOf("asset: #7")).toBeLessThan(html.indexOf("asset: #9"));
    expect(html).toContain("Der gewählte Ordner bestimmt die Galerie");
  }
});

test("invalid saved lists are reported without offering to overwrite them", () => {
  for (const value of ["7,invalid", [7, null], { id: 7 }]) {
    const html = renderToStaticMarkup(<BrickAssetListModal label="Bilder" value={value}
      imagesOnly folderActive={false} onApply={() => {}} onClose={() => {}} />);
    expect(html).toContain("Die gespeicherte Asset-Liste ist ungültig und wurde nicht verändert.");
    expect(html).toContain('disabled="">Übernehmen');
  }
});
