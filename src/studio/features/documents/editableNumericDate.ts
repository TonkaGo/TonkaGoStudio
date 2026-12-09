export type NumericDateKind = "core/numeric" | "core/date";

export interface NumericDateState {
  value: number | string | null;
  valid: boolean;
  requiredMissing: boolean;
}

// Invalid input must block saving; requiredMissing must block publishing.
export function attachNumericDateEditable(
  marker: HTMLElement,
  kind: NumericDateKind,
  onChange: (state: NumericDateState) => void,
): { input: HTMLInputElement; read: () => NumericDateState } {
  const input = marker.ownerDocument.createElement("input");
  input.type = kind === "core/numeric" ? "number" : "date";
  input.setAttribute("aria-label", marker.getAttribute("data-tonkago-editable") ?? kind);
  if (kind === "core/numeric") {
    input.step = "any";
    const min = marker.getAttribute("data-tonkago-min");
    const max = marker.getAttribute("data-tonkago-max");
    if (min !== null) input.min = min;
    if (max !== null) input.max = max;
  }
  const width = marker.getAttribute("data-tonkago-width");
  if (width && /^\d+$/.test(width)) input.style.width = `${width}px`;
  input.value = marker.getAttribute("data-tonkago-value") ?? "";
  marker.replaceChildren(input);

  const read = (): NumericDateState => {
    const raw = input.value;
    const requiredMissing = marker.getAttribute("data-tonkago-required") === "true" && raw === "";
    let valid = !input.validity.badInput && !input.validity.rangeUnderflow && !input.validity.rangeOverflow;
    let value: number | string | null = null;
    if (raw !== "") {
      if (kind === "core/numeric") {
        const number = input.valueAsNumber;
        const precision = marker.getAttribute("data-tonkago-precision");
        valid = valid && Number.isFinite(number);
        if (precision !== null) valid = valid && decimalPlaces(raw) <= Number(precision);
        if (valid) value = number;
      } else {
        valid = valid && /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw.slice(0, 4) !== "0000" && Number.isFinite(input.valueAsNumber);
        if (valid) value = raw;
      }
    }
    return { value, valid, requiredMissing };
  };
  input.addEventListener("input", () => {
    const state = read();
    input.setAttribute("aria-invalid", String(!state.valid));
    if (state.valid) marker.setAttribute("data-tonkago-value", input.value);
    onChange(state);
  });
  return { input, read };
}

function decimalPlaces(raw: string): number {
  const match = raw.match(/^[+-]?(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match) return Infinity;
  const digits = `${match[1]}${match[2] ?? ""}`.replace(/^0+/, "");
  if (!digits) return 0;
  const trailingZeros = digits.length - digits.replace(/0+$/, "").length;
  return Math.max(0, (match[2] ?? "").length - Number(match[3] ?? 0) - trailingZeros);
}
