import { expect, test } from "bun:test";
import { buildWysiwygEditor } from "../src/studio/wysiwyg";

class Element extends EventTarget {
  style = {};
  children = [];
  innerHTML = "";

  setAttribute() {}

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  contains() {
    return false;
  }
}

function createDocument() {
  const doc = new EventTarget();
  doc.head = new Element();
  doc.defaultView = { setTimeout, clearTimeout };
  doc.getElementById = () => null;
  doc.getSelection = () => null;
  doc.createElement = () => new Element();
  return doc;
}

test("rich text input is available immediately, before the editor is removed", async () => {
  const doc = createDocument();
  const changes = [];
  const container = new Element();
  const { editor } = buildWysiwygEditor(doc, container, "<p>before</p>", (html) => changes.push(html), "Text");

  editor.innerHTML = "<p>latest</p>";
  editor.dispatchEvent(new Event("input"));

  expect(changes).toEqual(["<p>latest</p>"]);
  container.children = [];
  await new Promise((resolve) => setTimeout(resolve, 350));
  expect(changes).toEqual(["<p>latest</p>"]);
});

test("inline toolbar follows the editor in keyboard order", () => {
  const doc = createDocument();
  const container = new Element();
  const { editor } = buildWysiwygEditor(doc, container, "<p>text</p>", () => {}, "Text", "1.5em", [], undefined, true);
  const [first, second] = container.children[0].children;

  expect(first).toBe(editor);
  expect(second.className).toBe("tonkago-wysiwyg-toolbar");
});
