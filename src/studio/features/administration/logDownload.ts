import { t } from "../../i18n";
import { csvLines } from "../../shared/gridBatch";
import { rawValue, type GridColumn } from "../../ui/DataGrid";
import { columnDefsOf } from "../../ui/useColumnProfile";

export type LogFormat = "csv" | "json";

export interface LogSource<R> {
  columns: GridColumn<R>[];
  pageSize: number;
  readPage: (last: R | undefined, signal: AbortSignal) => Promise<R[]>;
}

function csvValue(value: unknown): string {
  return value != null && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
}

// Encode one page at a time so we don't retain all the API objects or
// change the grid while following the cursor. Only offer a complete file.
export async function logDownload<R extends { id: number }>(
  { columns, pageSize, readPage }: LogSource<R>, format: LogFormat, signal: AbortSignal,
): Promise<Blob> {
  const csv = format === "csv";
  const parts: BlobPart[] = csv ? ["\uFEFF", csvLines([columnDefsOf(columns).map(col => col.label)])] : ["["];
  let last: R | undefined;
  do {
    signal.throwIfAborted();
    const rows = await readPage(last, signal);
    signal.throwIfAborted();
    const next = rows.at(-1);
    if (!next) break;
    if (last && next.id === last.id) throw new Error(t("errors.action_failed"));
    if (csv) {
      parts.push("\r\n", csvLines(rows.map(row => columns.map(col => csvValue(rawValue(col, row))))));
    } else {
      if (last) parts.push(",");
      parts.push(rows.map(row => JSON.stringify(row)).join(",\n"));
    }
    if (rows.length < pageSize) break;
    last = next;
  } while (true);
  if (!csv) parts.push("]");
  return new Blob(parts, { type: csv ? "text/csv;charset=utf-8" : "application/json" });
}
