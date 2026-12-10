import { t } from "../../i18n";
export type EditableTableData = { data: string[][] };

const maxBytes = 1024 * 1024;
const encoder = new TextEncoder();

function validText(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return encoder.encode(value).length <= 4096;
}

function encode(data: EditableTableData): string {
  return JSON.stringify(data).replace(/[<>&]/g, (char) =>
    ({ "<": "\\u003c", ">": "\\u003e", "&": "\\u0026" })[char]!,
  ).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

function validData(value: unknown): value is EditableTableData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (Object.keys(obj).length !== 1 || !Array.isArray(obj.data) || obj.data.length > 100) return false;
  let width = -1;
  for (const row of obj.data) {
    if (!Array.isArray(row) || row.length < 1 || row.length > 100) return false;
    if (width === -1) width = row.length;
    if (width !== row.length || !row.every((cell) => typeof cell === "string" && validText(cell))) return false;
  }
  return encoder.encode(encode(obj as EditableTableData)).length <= maxBytes;
}

// The callback receives a complete replacement matrix, never a partial row.
export function attachEditableTable(
  marker: HTMLElement,
  onChange: (value: EditableTableData) => void,
  confirmDelete: () => Promise<boolean>,
): void {
  const doc = marker.ownerDocument;
  let parsed: unknown;
  try {
    parsed = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "");
  } catch {
    parsed = null;
  }
  if (!validData(parsed)) {
    marker.textContent = "Tabelle enthält ungültige Daten und kann nicht bearbeitet werden.";
    marker.setAttribute("role", "alert");
    return;
  }
  let rows = parsed.data.map((row) => row.slice());
  const copy = () => rows.map((row) => row.slice());
  const notice = doc.createElement("div");
  notice.setAttribute("role", "status");

  const commit = (next: string[][]): boolean => {
    const data = { data: next };
    if (!validData(data)) {
      notice.textContent = "Tabellengrenze überschritten oder ungültiger Text.";
      return false;
    }
    rows = next;
    marker.setAttribute("data-tonkago-data", encode(data));
    notice.textContent = "";
    onChange({ data: copy() });
    return true;
  };
  const button = (label: string, action: () => void, disabled = false) => {
    const element = doc.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.disabled = disabled;
    element.addEventListener("click", action);
    return element;
  };
  const redraw = () => {
    const toolbar = doc.createElement("div");
    toolbar.append(
      button("Zeile hinzufügen", () => {
        const next = copy();
        next.push(Array(next[0]?.length ?? 1).fill(""));
        if (commit(next)) redraw();
      }, rows.length >= 100),
      button("Spalte hinzufügen", () => {
        const next = copy();
        if (next.length === 0) next.push([""]);
        else next.forEach((row) => row.push(""));
        if (commit(next)) redraw();
      }, (rows[0]?.length ?? 0) >= 100),
    );
    const table = doc.createElement("table");
    const body = doc.createElement("tbody");
    if (rows.length) {
      const controls = doc.createElement("tr");
      controls.appendChild(doc.createElement("td"));
      rows[0].forEach((_, col) => {
        const cell = doc.createElement("td");
        cell.append(
          button(t("documents.table_col_left", { col: col + 1 }), () => {
            const next = copy();
            next.forEach((row) => { [row[col - 1], row[col]] = [row[col], row[col - 1]]; });
            if (commit(next)) redraw();
          }, col === 0),
          button(t("documents.table_col_right", { col: col + 1 }), () => {
            const next = copy();
            next.forEach((row) => { [row[col + 1], row[col]] = [row[col], row[col + 1]]; });
            if (commit(next)) redraw();
          }, col === rows[0].length - 1),
          button(t("documents.table_col_delete", { col: col + 1 }), () => {
            const before = JSON.stringify(rows);
            void confirmDelete().then((confirmed) => {
              if (!confirmed) return;
              if (JSON.stringify(rows) !== before) {
                notice.textContent = "Die Tabelle wurde geändert. Bitte erneut löschen.";
                return;
              }
              const next = copy();
              next.forEach((row) => row.splice(col, 1));
              if (commit(next[0].length ? next : [])) redraw();
            });
          }),
        );
        controls.appendChild(cell);
      });
      body.appendChild(controls);
    }
    rows.forEach((row, rowIndex) => {
      const tr = doc.createElement("tr");
      const controls = doc.createElement("td");
      controls.append(
        button(t("documents.table_row_up", { rowIndex: rowIndex + 1 }), () => {
          const next = copy();
          [next[rowIndex - 1], next[rowIndex]] = [next[rowIndex], next[rowIndex - 1]];
          if (commit(next)) redraw();
        }, rowIndex === 0),
        button(t("documents.table_row_down", { rowIndex: rowIndex + 1 }), () => {
          const next = copy();
          [next[rowIndex + 1], next[rowIndex]] = [next[rowIndex], next[rowIndex + 1]];
          if (commit(next)) redraw();
        }, rowIndex === rows.length - 1),
        button(t("documents.table_row_delete", { rowIndex: rowIndex + 1 }), () => {
          const before = JSON.stringify(rows);
          void confirmDelete().then((confirmed) => {
            if (!confirmed) return;
            if (JSON.stringify(rows) !== before) {
              notice.textContent = "Die Tabelle wurde geändert. Bitte erneut löschen.";
              return;
            }
            const next = copy();
            next.splice(rowIndex, 1);
            if (commit(next)) redraw();
          });
        }),
      );
      tr.appendChild(controls);
      row.forEach((cell, col) => {
        const td = doc.createElement("td");
        const input = doc.createElement("textarea");
        input.value = cell;
        input.setAttribute("aria-label", t("documents.table_cell_aria", { rowIndex: rowIndex + 1, col: col + 1 }));
        input.addEventListener("input", () => {
          const next = copy();
          next[rowIndex][col] = input.value;
          if (!commit(next)) input.value = rows[rowIndex][col];
        });
        td.appendChild(input);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    marker.replaceChildren(toolbar, table, notice);
  };
  redraw();
}
