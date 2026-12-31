// Rules of the accept attribute, so that a dropped file is checked like a
// selected one.

const entries = (accept: string) => accept.split(",").map(entry => entry.trim().toLowerCase()).filter(Boolean);

/** Readable names of the allowed types: ".csv,image/*" gives CSV and IMAGE. */
export function fileTypes(accept: string): string[] {
  const names = entries(accept).map(entry =>
    entry.startsWith(".") ? entry.slice(1) : entry.endsWith("/*") ? entry.slice(0, -2) : entry.split("/")[1]);
  return [...new Set(names.filter(Boolean).map(name => name.toUpperCase()))];
}

/** Why a file cannot be used, or nothing when it fits. */
export function fileProblem(file: Pick<File, "name" | "size" | "type">, accept = "", maxBytes?: number): "type" | "size" | undefined {
  const allowed = entries(accept);
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  const fits = allowed.length === 0 || allowed.some(entry =>
    entry.startsWith(".") ? name.endsWith(entry) : entry.endsWith("/*") ? type.startsWith(entry.slice(0, -1)) : type === entry);
  if (!fits) return "type";
  return maxBytes !== undefined && file.size > maxBytes ? "size" : undefined;
}
