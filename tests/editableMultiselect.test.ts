import { expect, test } from "bun:test";
import { attachMultiselectEditable } from "../src/studio/features/documents/editableMultiselect";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "recyclebin.element": "Element",
  },
}));

function fakeSelect(raw: string, initial: string[]) {
  let handler: (() => void) | undefined;
  const attributes: Record<string, string> = { "data-tonkago-values": raw };
  const select = {
    multiple: true,
    selectedOptions: initial.map((value) => ({ value })),
    getAttribute: (name: string) => attributes[name] ?? null,
    setAttribute: (name: string, value: string) => { attributes[name] = value; },
    addEventListener: (_event: string, callback: () => void) => { handler = callback; },
  };
  return {
    select: select as unknown as HTMLSelectElement,
    change: (values: string[]) => {
      select.selectedOptions = values.map((value) => ({ value }));
      handler?.();
    },
    attributes,
  };
}

test("keeps retained order, removed options and empty selection", () => {
  const fake = fakeSelect('["b","missing","a","b"]', ["a", "b", "missing"]);
  const changes: string[][] = [];
  attachMultiselectEditable(fake.select, (values) => changes.push(values));
  fake.change(["a", "b", "missing", "new"]);
  expect(changes[0]).toEqual(["b", "missing", "a", "b", "new"]);
  fake.change([]);
  expect(changes[1]).toEqual([]);
  expect(fake.attributes["data-tonkago-values"]).toBe("[]");
  fake.change(["a", "b"]);
  expect(changes[2]).toEqual(["a", "b"]);
});

test("rejects malformed or non-string data instead of silently clearing it", () => {
  for (const raw of ["{", "null", '["ok",null]', "{}"]) {
    expect(() => attachMultiselectEditable(fakeSelect(raw, []).select, () => {})).toThrow();
  }
});
