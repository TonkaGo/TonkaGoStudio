import { expect, test } from "bun:test";

import type { EditableField } from "../src/studio/features/schema/ClassLayoutEditor";
import type { ClassLayoutNode } from "../src/api/types";
import { fieldEdits, toDefinition, toEditable } from "../src/studio/features/schema/classFields";

test("a stored field survives the form unchanged", () => {
  const field = {
    name: "size", type: "select", required: true, locked: true, options: ["s", "m"], max_items: 2,
    allowed_classes: ["product"], title: "Size", tooltip: "Choose", width: "50",
  };
  expect(toDefinition(toEditable(field))).toEqual(field);
});

test("empty settings are left out of the definition", () => {
  expect(toDefinition(toEditable({ name: " title ", type: "input" }))).toEqual({ name: "title", type: "input" });
});

test("renaming, removing and adding keep fields and layout in step", () => {
  let fields: EditableField[] = [toEditable({ name: "a", type: "input" })];
  let layout: ClassLayoutNode[] = [{ type: "panel", children: [{ type: "field", field: "a" }] }];
  let touched = 0;
  const edits = () => fieldEdits(
    fields,
    (next) => { fields = typeof next === "function" ? next(fields) : next; },
    (next) => { layout = typeof next === "function" ? next(layout) : next; },
    () => { touched += 1; },
  );
  edits().patchField(0, { name: "b" });
  expect(fields[0].name).toBe("b");
  expect(layout[0].children?.[0].field).toBe("b");
  expect(edits().addField("number")).toBe("feld_2");
  edits().removeField("b");
  expect(fields.map((field) => field.name)).toEqual(["feld_2"]);
  expect(layout[0].children).toEqual([]);
  expect(touched).toBe(3);
});
