import { expect, test } from "bun:test";
import { attachVideoEditable } from "../src/studio/features/documents/editableVideo";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.name": "Name",
    "recyclebin.element": "Element",
  },
}));

function setup(initialID = "") {
  const attributes: Record<string, string> = { "data-tonkago-value": initialID };
  const elements: Array<{
    tagName: string;
    listeners: Record<string, () => void>;
    attributes: Record<string, string>;
    style: Record<string, string>;
    dataset: Record<string, string>;
    hidden: boolean;
    disabled: boolean;
    className: string;
    textContent: string;
    children: unknown[];
    src: string;
    removed: string[];
    setAttribute: (name: string, value: string) => void;
    addEventListener: (name: string, callback: () => void) => void;
    removeAttribute: (name: string) => void;
    load: () => void;
    append: (...children: unknown[]) => void;
  }> = [];
  const marker = {
    ownerDocument: {
      createElement(tagName: string) {
        const element = {
          tagName,
          listeners: {} as Record<string, () => void>,
          attributes: {} as Record<string, string>,
          style: {} as Record<string, string>,
          dataset: {} as Record<string, string>,
          hidden: false,
          disabled: false,
          className: "",
          textContent: "",
          children: [] as unknown[],
          src: "",
          removed: [] as string[],
          setAttribute(name: string, value: string) { this.attributes[name] = value; },
          addEventListener(name: string, callback: () => void) { this.listeners[name] = callback; },
          removeAttribute(name: string) { this.removed.push(name); this.src = ""; },
          load() {},
          append(...children: unknown[]) { this.children.push(...children); },
        };
        elements.push(element);
        return element;
      },
    },
    getAttribute(name: string) { return attributes[name] ?? null; },
    setAttribute(name: string, value: string) { attributes[name] = value; },
    replaceChildren(..._children: unknown[]) {},
    style: {} as Record<string, string>,
    listeners: {} as Record<string, (event: { preventDefault: () => void; dataTransfer?: { types: string[]; getData: (name: string) => string; dropEffect: string } }) => void>,
    addEventListener(name: string, callback: (event: { preventDefault: () => void; dataTransfer?: { types: string[]; getData: (name: string) => string; dropEffect: string } }) => void) { this.listeners[name] = callback; },
  };
  let chooseAsset: ((assetID: string) => void) | undefined;
  const states: Array<{ asset_id: string }> = [];
  const widget = attachVideoEditable(
    marker as unknown as HTMLElement,
    (select) => { chooseAsset = select; },
    (state) => states.push(state),
  );
  return { attributes, elements, marker, states, widget, chooseAsset: () => chooseAsset };
}

const click = (element: unknown) =>
  (element as { listeners: Record<string, (event: { preventDefault: () => void; stopPropagation: () => void }) => void> }).listeners.click({
    preventDefault() {},
    stopPropagation() {},
  });

test("video helper previews only local asset URLs and round-trips selection and clearing", () => {
  const { attributes, marker, states, widget, chooseAsset } = setup("42");
  expect(widget.video.src).toBe("/admin/api/v1/assets/42/content");
  expect(widget.read()).toEqual({ asset_id: "42" });
  // Filled video shows the player, empty zone stays hidden.
  expect((widget.video as unknown as { hidden: boolean }).hidden).toBe(false);

  click(widget.selectButton);
  chooseAsset()?.("84");
  expect(widget.video.src).toBe("/admin/api/v1/assets/84/content");
  expect(attributes["data-tonkago-value"]).toBe("84");
  expect(states[0]).toEqual({ asset_id: "84" });

  click(widget.clearButton);
  expect((widget.video as unknown as { removed: string[] }).removed).toContain("src");
  expect((widget.video as unknown as { hidden: boolean }).hidden).toBe(true);
  expect(widget.read()).toEqual({ asset_id: "" });
  expect(states[1]).toEqual({ asset_id: "" });

  // Drag&drop from the asset tree lands on the marker.
  marker.listeners.drop?.({
    preventDefault() {},
    dataTransfer: {
      types: ["text/tonkago-asset"],
      dropEffect: "",
      getData: (name: string) => name === "text/tonkago-asset" ? "9" : name === "text/tonkago-asset-mime" ? "video/mp4" : "",
    },
  });
  expect(attributes["data-tonkago-value"]).toBe("9");
  expect(widget.video.src).toBe("/admin/api/v1/assets/9/content");
});

test("video helper shows the ReferenceCMS drop zone while empty and ignores invalid IDs", () => {
  const { attributes, elements, widget, states } = setup("");
  const zone = elements.find((element) => element.className.includes("tonkago-media-dropzone"));
  expect(zone?.children.length).toBeGreaterThan(0);
  expect((widget.video as unknown as { hidden: boolean }).hidden).toBe(true);
  expect(zone?.hidden).toBe(false);

  widget.setAssetID("https://example.test/video.mp4");
  widget.setAssetID("9223372036854775808");
  expect(attributes["data-tonkago-value"]).toBe("");
  expect(zone?.hidden).toBe(false);
  expect(states).toHaveLength(0);

  widget.setAssetID("7");
  expect(zone?.hidden).toBe(true);
  expect((widget.video as unknown as { hidden: boolean }).hidden).toBe(false);
});

test("video helper ignores invalid and remote-looking asset IDs", () => {
  const { attributes, widget, states } = setup("https://example.test/video.mp4");
  expect(widget.video.src).toBe("");
  expect(widget.read()).toEqual({ asset_id: "" });

  widget.setAssetID("https://example.test/video.mp4");
  widget.setAssetID("9223372036854775808");
  expect(attributes["data-tonkago-value"]).toBe("https://example.test/video.mp4");
  expect(widget.video.src).toBe("");
  expect(states).toHaveLength(0);
});
