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
    src: string;
    removed: string[];
    setAttribute: (name: string, value: string) => void;
    addEventListener: (name: string, callback: () => void) => void;
    removeAttribute: (name: string) => void;
    load: () => void;
  }> = [];
  const marker = {
    ownerDocument: {
      createElement(tagName: string) {
        const element = {
          tagName,
          listeners: {} as Record<string, () => void>,
          attributes: {} as Record<string, string>,
          style: {} as Record<string, string>,
          src: "",
          removed: [] as string[],
          setAttribute(name: string, value: string) { this.attributes[name] = value; },
          addEventListener(name: string, callback: () => void) { this.listeners[name] = callback; },
          removeAttribute(name: string) { this.removed.push(name); this.src = ""; },
          load() {},
        };
        elements.push(element);
        return element;
      },
    },
    getAttribute(name: string) { return attributes[name] ?? null; },
    setAttribute(name: string, value: string) { attributes[name] = value; },
    replaceChildren(..._children: unknown[]) {},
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

test("video helper previews only local asset URLs and round-trips selection and clearing", () => {
  const { attributes, states, widget, chooseAsset } = setup("42");
  expect(widget.video.src).toBe("/asset/42");
  expect(widget.read()).toEqual({ asset_id: "42" });

  (widget.selectButton as unknown as { listeners: Record<string, () => void> }).listeners.click();
  chooseAsset()?.("84");
  expect(widget.video.src).toBe("/asset/84");
  expect(attributes["data-tonkago-value"]).toBe("84");
  expect(states[0]).toEqual({ asset_id: "84" });

  (widget.clearButton as unknown as { listeners: Record<string, () => void> }).listeners.click();
  expect((widget.video as unknown as { removed: string[] }).removed).toContain("src");
  expect(widget.read()).toEqual({ asset_id: "" });
  expect(states[1]).toEqual({ asset_id: "" });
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
