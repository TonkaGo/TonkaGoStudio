import { t } from "../../i18n";
// Preserve the stored order (including values removed from the template store)
// instead of replacing it with the DOM's option order on every change.
export function attachMultiselectEditable(
  select: HTMLSelectElement,
  onChange: (values: string[]) => void,
): void {
  const raw = select.getAttribute("data-tonkago-values");
  let parsed: unknown;
  try {
    parsed = raw === null ? null : JSON.parse(raw);
  } catch {
    throw new Error(t("documents.invalid_multiselect_values"));
  }
  if (!select.multiple || !Array.isArray(parsed) || !parsed.every((value) => typeof value === "string")) {
    throw new Error(t("documents.multiselect_array"));
  }
  let values: string[] = [...parsed];
  select.addEventListener("change", () => {
    const selected = Array.from(select.selectedOptions, (option) => option.value);
    const selectedSet = new Set(selected);
    const next = values.filter((value) => selectedSet.has(value));
    const retained = new Set(next);
    for (const value of selected) {
      if (!retained.has(value)) {
        next.push(value);
        retained.add(value);
      }
    }
    values = next;
    select.setAttribute("data-tonkago-values", JSON.stringify(values));
    onChange([...values]);
  });
}
