import { expect, test } from "bun:test";
import { attachInlineImage } from "../src/studio/inlineImage";

class Element extends EventTarget {
  attributes = new Map();
  children = [];
  classList = { add: () => {}, remove: () => {} };
  style = {};
  value = "";
  src = "";
  alt = "";
  title = "";

  constructor(tag = "") { super(); this.tag = tag; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  appendChild(child) { this.children.push(child); return child; }
  insertBefore(child, reference) { this.children.splice(this.children.indexOf(reference), 0, child); }
  querySelector(selector) {
    if (selector === "figure.tonkago-editable-image") return this.figure ?? null;
    if (selector === "img") return this.image ?? null;
    if (selector === "a") return this.anchor ?? null;
    if (selector === "figcaption") return this.caption ?? null;
    return null;
  }
  focus() {}
  closest() { return null; }
  remove() { this.removed = true; }
}

function fixture(data, existing = true) {
  const marker = new Element("span");
  marker.ownerDocument = { createElement: (tag) => new Element(tag) };
  marker.setAttribute("data-tonkago-data", JSON.stringify(data));
  if (existing) {
    marker.figure = new Element("figure");
    marker.figure.image = new Element("img");
    marker.figure.image.src = "/original-thumbnail";
    marker.figure.anchor = new Element("a");
    marker.figure.caption = new Element("figcaption");
  }
  return marker;
}

function drop(element, id, mime) {
  const event = new Event("drop", { cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      types: ["text/tonkago-asset", "text/tonkago-asset-mime"],
      getData: (type) => type === "text/tonkago-asset" ? id : mime,
    },
  });
  element.dispatchEvent(event);
}

test("existing image and metadata remain in place while changing fields and image", () => {
  const marker = fixture({ asset_id: "4", alt: "old", caption: "caption", classes: "wide", extra: 7, link: "/old" });
  marker.setAttribute("data-tonkago-thumbnail", "content");
  const changes = [];
  attachInlineImage(marker, (data) => changes.push(data));
  const figure = marker.figure;
  const image = figure.image;
  const [alt] = figure.children[0].children;
  expect(image.src).toBe("/original-thumbnail");
  alt.value = "new";
  alt.dispatchEvent(new Event("input"));
  drop(figure, "8", "application/pdf");
  expect(changes).toHaveLength(1);
  drop(figure, "9", "image/png");
  expect(image.src).toBe("/admin/api/v1/assets/9/thumb/content");
  expect(image.alt).toBe("new");
  expect(changes.at(-1)).toEqual({
    asset_id: "9", alt: "new", caption: "caption", classes: "wide", extra: 7, link: "/old",
  });
});

test("empty image receives a valid dropped image without losing data", () => {
  const marker = fixture({ caption: "caption" }, false);
  const changes = [];
  attachInlineImage(marker, (data) => changes.push(data));
  const figure = marker.children[0];
  const placeholder = figure.children[0];
  drop(figure, "-1", "image/png");
  expect(changes).toHaveLength(0);
  drop(figure, "11", "image/png");
  expect(placeholder.removed).toBe(true);
  expect(figure.children[1].src).toBe("/admin/api/v1/assets/11/content");
  expect(figure.children[1].alt).toBe("caption");
  expect(changes).toEqual([{ caption: "caption", asset_id: "11" }]);
});

test("invalid image data is not silently discarded", () => {
  const marker = fixture([]);
  expect(() => attachInlineImage(marker, () => {})).toThrow("Ungültige Bild-Editable-Daten");
});
