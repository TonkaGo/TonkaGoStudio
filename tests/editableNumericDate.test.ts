import { expect, test } from "bun:test";
import { attachNumericDateEditable } from "../src/studio/features/documents/editableNumericDate";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "recyclebin.element": "Element",
  },
}));

function setup(attributes: Record<string, string>, kind: "core/numeric" | "core/date") {
  const listeners: Record<string, () => void> = {};
  const input = {
    type: "", value: "", step: "", min: "", max: "", style: { width: "" },
    validity: { badInput: false, rangeUnderflow: false, rangeOverflow: false },
    get valueAsNumber() {
      return this.value === "" ? NaN : this.type === "date" ? Date.parse(`${this.value}T00:00:00Z`) : Number(this.value);
    },
    setAttribute() {},
    addEventListener(name: string, callback: () => void) { listeners[name] = callback; },
  };
  const marker = {
    ownerDocument: { createElement: () => input },
    getAttribute: (name: string) => attributes[name] ?? null,
    setAttribute: (name: string, value: string) => { attributes[name] = value; },
    replaceChildren() {},
  };
  const states: unknown[] = [];
  const widget = attachNumericDateEditable(marker as unknown as HTMLElement, kind, (state) => states.push(state));
  return { input, widget, states, change: () => listeners.input() };
}

test("numeric preserves zero and reports cleared required values separately", () => {
  const { input, widget, states, change } = setup({
    "data-tonkago-value": "0", "data-tonkago-required": "true", "data-tonkago-precision": "2",
  }, "core/numeric");
  expect(widget.read()).toEqual({ value: 0, valid: true, requiredMissing: false });
  input.value = "";
  change();
  expect(states[0]).toEqual({ value: null, valid: true, requiredMissing: true });
  input.value = "1.234";
  change();
  expect(states[1]).toEqual({ value: null, valid: false, requiredMissing: false });
  input.value = "1.20";
  change();
  expect(states[2]).toEqual({ value: 1.2, valid: true, requiredMissing: false });
});

test("precision handles exponent and integer trailing zeroes", () => {
  const { input, states, change } = setup({ "data-tonkago-precision": "0" }, "core/numeric");
  input.value = "100e-2";
  change();
  expect(states[0]).toEqual({ value: 1, valid: true, requiredMissing: false });
  input.value = "101e-2";
  change();
  expect(states[1]).toEqual({ value: null, valid: false, requiredMissing: false });
});

test("numeric reports invalid browser input without overwriting the marker", () => {
  const attrs = { "data-tonkago-value": "0" };
  const { input, states, change } = setup(attrs, "core/numeric");
  input.value = "";
  input.validity.badInput = true;
  change();
  expect(states[0]).toEqual({ value: null, valid: false, requiredMissing: false });
  expect(attrs["data-tonkago-value"]).toBe("0");
});

test("date round-trips ISO values and clearing produces null", () => {
  const { input, widget, states, change } = setup({ "data-tonkago-value": "2024-02-29" }, "core/date");
  expect(widget.read()).toEqual({ value: "2024-02-29", valid: true, requiredMissing: false });
  input.value = "";
  change();
  expect(states[0]).toEqual({ value: null, valid: true, requiredMissing: false });
});
