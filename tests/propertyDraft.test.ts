import { expect, test } from "bun:test";

import type { ElementProperty } from "../src/api/elements";
import { changedPropertyKeys } from "../src/studio/features/elements/propertyDraft";

const property = (key: string, more: Partial<ElementProperty> = {}): ElementProperty =>
  ({ key, type: "text", data: "a", inheritable: false, inherited: false, ...more });

test("opening the properties is no change, inherited ones included", () => {
  const stored = [property("own"), property("parent", { inherited: true, inheritable: true })];
  expect([...changedPropertyKeys(stored, stored)]).toEqual([]);
});

test("edited, new and overriding properties are changes", () => {
  const stored = [property("own"), property("flag"), property("parent", { inherited: true })];
  const staged = [property("own", { data: "b" }), property("flag", { inheritable: true }), property("parent"), property("new")];
  expect([...changedPropertyKeys(staged, stored)]).toEqual(["own", "flag", "parent", "new"]);
});
