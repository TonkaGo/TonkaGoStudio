import { expect, test } from "bun:test";
import { attachInlineBrickField } from "../src/studio/inlineBrickField";

class Element extends EventTarget {
  attributes = new Map();
  children = [];
  style = {};
  value = "";
  textContent = "";
  isConnected = true;

  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  querySelector() { return null; }
  closest() { return this.anchor ?? null; }
  replaceChildren(...children) { this.children = children; }
  appendChild(child) { this.children.push(child); return child; }
  getBoundingClientRect() { return { width: 40 }; }
}

test("marked text fields replace the rendered content and report edits", () => {
  const doc = { createElement: () => new Element() };
  const marker = new Element();
  marker.ownerDocument = doc;
  marker.setAttribute("data-tonkago-brick-field", "text");
  const brick = { ownerDocument: doc, querySelectorAll: () => [marker] };
  const changes = [];
  expect(attachInlineBrickField(brick, { name: "text", type: "input" }, "Before", (value) => changes.push(value), [], () => {})).toBe(true);
  const input = marker.children[0];
  expect(input.value).toBe("Before");
  input.value = "After";
  input.dispatchEvent(new Event("input"));
  expect(changes).toEqual(["After"]);
  expect(marker.getAttribute("data-tonkago-value")).toBe("After");
});

test("legacy templates and unsupported field types retain their separate widgets", () => {
  const marker = new Element();
  marker.setAttribute("data-tonkago-brick-field", "text");
  const brick = { querySelectorAll: () => [marker] };
  expect(attachInlineBrickField(brick, { name: "other", type: "input" }, "", () => {}, [], () => {})).toBe(false);
  expect(attachInlineBrickField(brick, { name: "text", type: "asset" }, "", () => {}, [], () => {})).toBe(false);
});

test("editing a marked link label prevents anchor navigation", () => {
  const doc = { createElement: () => new Element() };
  const marker = new Element();
  marker.ownerDocument = doc;
  marker.anchor = new Element();
  marker.setAttribute("data-tonkago-brick-field", "label");
  const brick = { ownerDocument: doc, querySelectorAll: () => [marker] };
  expect(attachInlineBrickField(brick, { name: "label", type: "input" }, "", () => {}, [], () => {})).toBe(true);
  const click = new Event("click", { cancelable: true });
  marker.anchor.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
});
