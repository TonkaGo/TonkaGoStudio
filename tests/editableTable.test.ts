import { expect, test } from "bun:test";
import { attachEditableTable, type EditableTableData } from "../src/studio/features/documents/editableTable";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "bricks.move_up": "nach oben",
    "common.name": "Name",
    "recyclebin.element": "Element",
    "schema.tab": "Tab",
  },
}));
// Additional German texts (dynamically built or fragment-matched expectations).
useI18nStore.setState((state) => ({
  messages: {
    ...state.messages,
    "documents.table_cell_aria": "Zeile {rowIndex}, Spalte {col}",
    "documents.table_col_left": "Spalte {col} nach links",
    "documents.table_col_right": "Spalte {col} nach rechts",
    "documents.table_col_delete": "Spalte {col} löschen",
    "documents.table_row_up": "Zeile {rowIndex} nach oben",
    "documents.table_row_down": "Zeile {rowIndex} nach unten",
    "documents.table_row_delete": "Zeile {rowIndex} löschen",
  },
}));

class Element {
  children: Element[] = [];
  attributes: Record<string, string> = {};
  listeners: Record<string, () => void> = {};
  textContent = "";
  value = "";
  disabled = false;
  type = "";
  ownerDocument!: DocumentFake;
  constructor(public tagName: string) {}
  append(...children: Element[]) { this.children.push(...children); }
  appendChild(child: Element) { this.children.push(child); return child; }
  replaceChildren(...children: Element[]) { this.children = children; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  getAttribute(name: string) { return this.attributes[name] ?? null; }
  addEventListener(name: string, listener: () => void) { this.listeners[name] = listener; }
  fire(name: string) { if (!this.disabled) this.listeners[name]?.(); }
}

class DocumentFake {
  confirmed = true;
  createElement(tag: string) {
    const element = new Element(tag);
    element.ownerDocument = this;
    return element;
  }
}

function setup(raw: string) {
  const doc = new DocumentFake();
  const marker = doc.createElement("div");
  marker.setAttribute("data-tonkago-data", raw);
  const changes: EditableTableData[] = [];
  attachEditableTable(marker as unknown as HTMLElement, (value) => changes.push(value), async () => doc.confirmed);
  const find = (label: string) => {
    const visit = (node: Element): Element | undefined =>
      node.textContent === label ? node : node.children.map(visit).find(Boolean);
    const found = visit(marker);
    if (!found) throw new Error(`Missing ${label}`);
    return found;
  };
  const textarea = (label: string) => {
    const visit = (node: Element): Element | undefined =>
      node.getAttribute("aria-label") === label ? node : node.children.map(visit).find(Boolean);
    const found = visit(marker);
    if (!found) throw new Error(`Missing ${label}`);
    return found;
  };
  return { doc, marker, changes, find, textarea };
}

test("editing, row and column reordering and confirmed removal preserve matrix", async () => {
  const f = setup('{"data":[["a","b"],["c","d"]]}');
  const cell = f.textarea("Zeile 1, Spalte 1");
  cell.value = "<script>";
  cell.fire("input");
  expect(f.changes.at(-1)).toEqual({ data: [["<script>", "b"], ["c", "d"]] });
  f.find("Spalte 1 nach rechts").fire("click");
  f.find("Zeile 2 nach oben").fire("click");
  expect(f.changes.at(-1)).toEqual({ data: [["d", "c"], ["b", "<script>"]] });
  f.doc.confirmed = false;
  f.find("Zeile 1 löschen").fire("click");
  await Promise.resolve();
  expect(f.changes).toHaveLength(3);
  f.doc.confirmed = true;
  f.find("Zeile 1 löschen").fire("click");
  await Promise.resolve();
  expect(f.changes.at(-1)).toEqual({ data: [["b", "<script>"]] });
  f.find("Spalte 2 löschen").fire("click");
  await Promise.resolve();
  expect(f.changes.at(-1)).toEqual({ data: [["b"]] });
  f.find("Spalte 1 löschen").fire("click");
  await Promise.resolve();
  expect(f.changes.at(-1)).toEqual({ data: [] });
  f.find("Zeile hinzufügen").fire("click");
  expect(f.changes.at(-1)).toEqual({ data: [[""]] });
});

test("invalid saved data and too large or invalid input cannot replace data", () => {
  for (const raw of ["null", '{"data":[["a"],[]]}', '{"data":[[null]]}', '{"data":[],"extra":1}']) {
    const f = setup(raw);
    expect(f.marker.getAttribute("role")).toBe("alert");
    expect(f.changes).toHaveLength(0);
  }
  const f = setup('{"data":[["safe"]]}');
  const cell = f.textarea("Zeile 1, Spalte 1");
  for (const value of ["x".repeat(4097), "\ud800"]) {
    cell.value = value;
    cell.fire("input");
    expect(cell.value).toBe("safe");
    expect(f.changes).toHaveLength(0);
  }
});

test("does not delete a row if its contents change while confirmation is open", async () => {
  const doc = new DocumentFake();
  const marker = doc.createElement("div");
  marker.setAttribute("data-tonkago-data", '{"data":[["before"]]}');
  let resolve: (value: boolean) => void = () => {};
  const changes: EditableTableData[] = [];
  attachEditableTable(marker as unknown as HTMLElement, (value) => changes.push(value),
    () => new Promise<boolean>((done) => { resolve = done; }));
  const table = marker.children[1];
  const row = table.children[0].children[1];
  row.children[0].children[2].fire("click");
  const input = row.children[1].children[0];
  input.value = "after";
  input.fire("input");
  resolve(true);
  await Promise.resolve();
  expect(changes).toEqual([{ data: [["after"]] }]);
});
