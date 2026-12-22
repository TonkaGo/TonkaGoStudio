// Shared grid helpers (editor-style Grid 2.0): sequential batch
// deletes and client-side CSV export of the current page.
import { t } from "../i18n";
import { ApiError } from "../../api/client";

// csvCell escapes one CSV value (semicolon delimiter, Excel-friendly
// UTF-8 BOM so Umlaute survive).
function csvCell(value: string): string {
  // A leading =, +, -, @, tab or CR would run as a spreadsheet formula
  // (CSV injection): prefix such values with an apostrophe, like the
  // server-side export does.
  if (/^[=+\-@\t\r]/.test(value)) {
    value = "'" + value;
  }
  if (/[";\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// exportCSV downloads the given rows as a CSV file.
export function exportCSV(filename: string, headers: string[], rows: string[][]): void {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(";"));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export interface BatchProgress {
  done: number;
  total: number;
  failures: { id: number; message: string }[];
}

// deleteSequential removes ids one by one through the given delete
// function (the delete guards answer 409 with dependency reasons).
export async function deleteSequential(
  ids: number[],
  remove: (id: number) => Promise<void>,
  onProgress?: (progress: BatchProgress) => void,
): Promise<BatchProgress> {
  const progress: BatchProgress = { done: 0, total: ids.length, failures: [] };
  for (const id of ids) {
    try {
      await remove(id);
    } catch (err) {
      progress.failures.push({ id, message: err instanceof ApiError ? err.message : t("errors.action_failed") });
    }
    progress.done += 1;
    onProgress?.({ ...progress });
  }
  return progress;
}

// failureSummary renders the failed batch deletes for the UI.
export function failureSummary(failures: { id: number; message: string }[], max = 5): string {
  return failures
    .slice(0, max)
    .map((failure) => `#${failure.id}: ${failure.message}`)
    .join(" · ") + (failures.length > max ? t("common.batch_more", { count: failures.length - max }) : "");
}
