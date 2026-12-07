import { expect, test } from "bun:test";
import { attachInlineLink } from "../src/studio/inlineEditable";

class Element extends EventTarget {
  attributes = new Map();
  children = [];
  classList = { add: () => {} };
  textContent = "";
  value = "";

  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); return child; }
  querySelector() { return this.link; }
  focus() { this.focused = true; }
}

test("inline link keeps the rendered link and reports label, target and internal selections", () => {
  const marker = new Element();
  marker.ownerDocument = { createElement: () => new Element() };
  marker.link = new Element();
  marker.link.textContent = "Existing";
  marker.setAttribute("data-tonkago-target", "/original");
  const changes = [];
  let pick;
  attachInlineLink(marker, (value) => changes.push(value), (onPick) => { pick = onPick; });

  const [target, choose] = marker.children[0].children;
  marker.link.textContent = "New label";
  marker.link.dispatchEvent(new Event("input"));
  target.value = "/other";
  target.dispatchEvent(new Event("input"));
  choose.dispatchEvent(new Event("click"));
  pick("/_tonkago/document/7");

  expect(changes).toEqual([
    { label: "New label", target: "/original" },
    { label: "New label", target: "/other" },
    { label: "New label", target: "/_tonkago/document/7" },
  ]);
  expect(marker.getAttribute("data-tonkago-value")).toBe("New label");
  expect(marker.getAttribute("data-tonkago-target")).toBe("/_tonkago/document/7");
  const click = new Event("click", { cancelable: true });
  marker.link.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
});

test("inline link prevents line breaks and pastes plain text on one line", () => {
  const marker = new Element();
  const commands = [];
  marker.ownerDocument = {
    createElement: () => new Element(),
    execCommand: (...args) => { commands.push(args); return true; },
  };
  marker.link = new Element();
  attachInlineLink(marker, () => {}, () => {});

  const enter = new Event("keydown", { cancelable: true });
  Object.defineProperty(enter, "key", { value: "Enter" });
  marker.link.dispatchEvent(enter);
  const paste = new Event("paste", { cancelable: true });
  Object.defineProperty(paste, "clipboardData", { value: { getData: () => "first\r\nsecond\nthird" } });
  marker.link.dispatchEvent(paste);

  expect(enter.defaultPrevented).toBe(true);
  expect(paste.defaultPrevented).toBe(true);
  expect(commands).toEqual([["insertText", false, "first second third"]]);
});

test("wrapping a link around content changes its target without replacing that content or label", () => {
  const marker = new Element();
  marker.ownerDocument = { createElement: () => new Element() };
  marker.link = new Element();
  marker.link.textContent = "image caption";
  marker.setAttribute("data-tonkago-wrap", "1");
  marker.setAttribute("data-tonkago-value", "stored label");
  marker.setAttribute("data-tonkago-target", "/old");
  const changes = [];
  attachInlineLink(marker, (value) => changes.push(value), () => {});
  const [target] = marker.children[0].children;
  target.value = "/new";
  target.dispatchEvent(new Event("input"));
  marker.link.dispatchEvent(new Event("input"));
  expect(marker.link.contentEditable).toBeUndefined();
  expect(marker.link.textContent).toBe("image caption");
  expect(changes).toEqual([{ label: "stored label", target: "/new" }]);
  const nested = new Element();
  marker.link.link = nested;
  const fromLink = new Event("keydown", { cancelable: true });
  Object.defineProperty(fromLink, "key", { value: "Tab" });
  marker.link.dispatchEvent(fromLink);
  expect(fromLink.defaultPrevented).toBe(true);
  expect(target.focused).toBe(true);
  const fromButton = new Event("keydown", { cancelable: true });
  Object.defineProperty(fromButton, "key", { value: "Tab" });
  marker.children[0].children[1].dispatchEvent(fromButton);
  expect(fromButton.defaultPrevented).toBe(true);
  expect(nested.focused).toBe(true);
});
