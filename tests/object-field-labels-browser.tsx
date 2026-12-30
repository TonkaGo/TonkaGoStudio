// Isolated browser harness: every object field type shows its label on
// the first line and its control below, with the same gap and left edge.
// Checkboxes keep their label beside the box. No backend needed.
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import "../src/styles/main.scss";
import type { ClassField } from "../src/api/endpoints";
import { FieldInput } from "../src/studio/features/objects/FieldInput";

window.fetch = async () => new Response(JSON.stringify({ items: [], data: [] }), {
  status: 200, headers: { "Content-Type": "application/json" },
});

const types = [
  "input", "email", "number", "password", "textarea", "wysiwyg", "select", "multiselect", "gender",
  "date", "datetime", "time", "daterange", "slider", "quantityvalue", "color", "link",
  "country", "countries", "language", "languages", "relation", "relations", "asset", "assets", "fieldcollection",
];

createRoot(document.getElementById("root")!).render(
  <MemoryRouter>
    <div className="tab-content">
      <fieldset className="object-fields">
        <div className="object-layout">
          {[...types, "checkbox"].map((type) => (
            <fieldset className="object-field-scope" key={type} data-type={type}>
              <FieldInput
                field={{ name: type, type, options: ["a", "b"] } as ClassField}
                labelText={type}
                tooltipText=""
                language="en"
                value=""
                collections={[]}
                onChange={() => {}}
              />
            </fieldset>
          ))}
        </div>
      </fieldset>
    </div>
  </MemoryRouter>,
);

window.setTimeout(() => {
  const rows = types.map((type) => {
    const field = document.querySelector<HTMLElement>(`[data-type="${type}"] > .field`)!;
    const text = document.createRange();
    text.selectNodeContents(field.firstChild!);
    const label = text.getBoundingClientRect();
    const control = field.lastElementChild!.getBoundingClientRect();
    const own = field.getBoundingClientRect();
    return {
      type,
      gap: Math.round((control.top - label.bottom) * 10) / 10,
      left: Math.round(control.left - own.left),
      free: Math.round(own.right - control.right),
    };
  });
  const gap = rows[0].gap;
  const wrong = rows.filter((row) => Math.abs(row.gap - gap) > 1 || row.left !== 0 || row.free > 1);
  (window as unknown as { rows: unknown }).rows = rows;
  document.getElementById("result")!.textContent = wrong.length
    ? `FAIL ${wrong.map((row) => `${row.type} (gap ${row.gap}, left ${row.left}, free ${row.free})`).join(", ")}`
    : "PASS";
}, 1000);
