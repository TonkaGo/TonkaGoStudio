import { expect, test } from "bun:test";
import { updateBrickAssetPreview, updateBrickImageAlt } from "../src/studio/brickAssetPreview";

class Element {
  constructor(tag = "div", attributes = {}) {
    this.tag = tag;
    this.attributes = attributes;
    this.children = [];
    this.style = {};
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return name in this.attributes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  closest(selector) { return selector === "picture" && this.inPicture ? this : null; }
  appendChild(child) { child.parent = this; this.children.push(child); return child; }
  prepend(child) { child.parent = this; this.children.unshift(child); }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }
  querySelectorAll(selector) {
    const descendants = this.children.flatMap((child) => [child, ...child.querySelectorAll("*")]);
    if (selector === "*") return descendants;
    if (selector === "img") return descendants.filter((child) => child.tag === "img");
    const match = selector.match(/^(img)?\[([^\]]+)\]$/);
    return match ? descendants.filter((child) => (!match[1] || child.tag === match[1]) && child.hasAttribute(match[2])) : [];
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

function brick() {
  const root = new Element();
  root.ownerDocument = { createElement: (tag) => new Element(tag) };
  return root;
}

test("updates only the marked image while keeping figure, caption and other images", () => {
  const root = brick();
  const figure = root.appendChild(new Element("figure"));
  const image = figure.appendChild(new Element("img", { "data-tonkago-brick-asset": "asset_id", "data-tonkago-brick-alt": "caption" }));
  const caption = figure.appendChild(new Element("figcaption"));
  const other = root.appendChild(new Element("img"));
  other.src = "/other";
  updateBrickAssetPreview(root, "asset_id", "42");
  updateBrickImageAlt(root, "caption", "Description");
  expect(image.src).toBe("/admin/api/v1/assets/42/content");
  expect(image.alt).toBe("Description");
  expect(figure.children).toEqual([image, caption]);
  expect(other.src).toBe("/other");
});

test("ambiguous or responsive images are preserved and show a notice", () => {
  for (const responsive of [false, true]) {
    const root = brick();
    const first = root.appendChild(new Element("img", responsive ? { srcset: "/small 1x" } : {}));
    first.src = "/old";
    if (!responsive) root.appendChild(new Element("img"));
    updateBrickAssetPreview(root, "asset_id", "42");
    expect(first.src).toBe("/old");
    expect(root.querySelector("[data-tonkago-asset-preview-notice]").getAttribute("role")).toBe("status");
  }
});

test("creates an image for a marked empty asset without removing unrelated content", () => {
  const root = brick();
  const empty = root.appendChild(new Element("p", { "data-tonkago-brick-empty": "asset_id" }));
  const other = root.appendChild(new Element("p"));
  updateBrickAssetPreview(root, "asset_id", "42");
  expect(root.querySelector("img").src).toBe("/admin/api/v1/assets/42/content");
  expect(root.children).not.toContain(empty);
  expect(root.children).toContain(other);
});

test("does not mistake an image assigned to another asset field for the target", () => {
  const root = brick();
  const image = root.appendChild(new Element("img", { "data-tonkago-brick-asset": "other_asset" }));
  image.src = "/other";
  updateBrickAssetPreview(root, "asset_id", "42");
  expect(image.src).toBe("/other");
  expect(root.querySelector("[data-tonkago-asset-preview-notice]")).toBeTruthy();
});
