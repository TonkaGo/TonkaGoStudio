import { apiFetch } from "../../api/client";

// downloadBlob offers a file to the browser under the given name.
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

// downloadFrom loads an export of the admin API and offers it as a file.
export async function downloadFrom(path: string, filename: string, csrfToken?: string): Promise<void> {
  const response = await apiFetch(path, {}, csrfToken);
  downloadBlob(filename, await response.blob());
}
