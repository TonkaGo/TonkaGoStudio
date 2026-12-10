import { describe, expect, it } from "bun:test";
import { imageOverlayData, readImageCrop, readImageOverlays } from "../src/studio/features/documents/imageEditableData";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "documents.link_target": "Link-Ziel",
    "image.link_target_label": "Link-Ziel",
    "link.target": "Ziel",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "image.unsafe_link_target": "{label} enthält ein unsicheres Link-Ziel.",
    "image.invalid_link_target": "{label} enthält ein ungültiges Link-Ziel.",
    "image.invalid_overlay_data": "{label} enthält ungültige Daten.",
    "image.invalid_text": "{label} enthält ungültigen Text.",
    "image.crop_outside": "Der Zuschnitt liegt außerhalb des Bildes.",
    "image.overlay_outside": "{label} {index} liegt außerhalb des Bildes.",
    "image.overlay_width": "{label} {index} Breite",
    "image.overlay_height": "{label} {index} Höhe",
    "image.overlay_name": "{label} {index} Name",
    "image.overlay_title": "{label} {index} Titel",
    "image.not_an_image": "Das Asset ist kein Bild.",
    "image.crop_missing_dimensions": "Für den Zuschnitt fehlen die Bildabmessungen.",
  },
}));

describe("image editable crop and overlays", () => {
  it("validates crop percentages and overlay bounds", () => {
    expect(readImageCrop({
      cropLeft: 10, cropTop: 20, cropWidth: 50, cropHeight: 40, cropPercent: true,
    })).toEqual({
      cropLeft: 10, cropTop: 20, cropWidth: 50, cropHeight: 40, cropPercent: true,
    });
    expect(() => readImageCrop({
      cropLeft: 90, cropTop: 0, cropWidth: 20, cropHeight: 50,
    })).toThrow();
    expect(() => readImageOverlays([{ left: 90, top: 0, width: 20, height: 10 }], "Hotspots")).toThrow();
  });

  it("serializes markers and hotspots without dropping their link fields", () => {
    expect(imageOverlayData(
      [{ id: "hotspot-1", left: 10, top: 20, width: 30, height: 40, name: "Link", title: "Mehr", url: "/mehr" }],
      [{ id: "marker-1", left: 50, top: 60, width: 0, height: 0, name: "Punkt", title: "Ort", url: "/ort" }],
    )).toEqual({
      hotspots: [{ id: "hotspot-1", left: 10, top: 20, width: 30, height: 40, name: "Link", title: "Mehr", url: "/mehr" }],
      marker: [{ id: "marker-1", left: 50, top: 60, name: "Punkt", title: "Ort", url: "/ort" }],
    });
  });

  it("rejects unsafe hotspot destinations before saving", () => {
    expect(() => imageOverlayData(
      [{ id: "hotspot-1", left: 0, top: 0, width: 10, height: 10, name: "", title: "", url: "javascript:alert(1)" }],
      [],
    )).toThrow(/unsicheres Link-Ziel/);
  });
});
