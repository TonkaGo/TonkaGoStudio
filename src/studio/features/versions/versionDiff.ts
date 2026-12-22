// Comparison of two stored versions: values as readable rows and the
// changed words of a text.
import type { ClassField } from "../../../api/types";

export interface DiffPart {
  kind: "same" | "removed" | "added";
  text: string;
}

export interface VersionValue {
  key: string;
  label: string;
  /** Readable text without markup. */
  text: string;
  /** Exact stored value; it also differs for changed formatting. */
  raw: string;
}

export interface CompareRow {
  key: string;
  label: string;
  changed: boolean;
  /** The readable text is the same, only formatting or settings differ. */
  hiddenChange: boolean;
  parts: DiffPart[];
}

// Larger texts are shown as fully replaced, so the page stays responsive.
const MAX_CELLS = 1_000_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const BLOCK_END = /^(?:br|\/(?:p|div|li|h[1-6]|tr|blockquote))$/;
const TARGET = /\s(?:href|src|data-ref)\s*=\s*(?:"([^"]*)(?:"|$)|'([^']*)(?:'|$)|([^\s"'>]+))/gi;

function decodeEntities(value: string): string {
  return value.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{1,8}));/gi, (match, decimal, hex, name) => {
    if (name) return ENTITIES[String(name).toLowerCase()] ?? match;
    const code = parseInt(decimal ?? hex, decimal ? 10 : 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/**
 * plainText removes markup but names the targets of links and media, so a
 * changed address stays visible. It reads the text once from start to end:
 * stored text can be long and hostile. The result is only rendered as text.
 */
export function plainText(value: string): string {
  let result = "";
  let position = 0;
  let end = -1;
  let link = "";
  let found = false;
  const endLink = () => {
    if (link) result += ` (${link})`;
    link = "";
  };
  // A ">" inside an attribute ends the tag early; the rest then shows as text.
  while (position < value.length) {
    const start = value.indexOf("<", position);
    if (start < 0) break;
    // The next ">" serves every "<" before it.
    if (end < start) end = value.indexOf(">", start);
    if (end < 0) break;
    const name = /^\/?[a-z][a-z0-9]*|^!/i.exec(value.slice(start + 1, start + 20))?.[0].toLowerCase();
    if (!name) {
      result += value.slice(position, start + 1);
      position = start + 1;
      continue;
    }
    found = true;
    result += value.slice(position, start);
    position = end + 1;
    if (name === "a" || name === "/a") endLink();
    if (BLOCK_END.test(name)) result += "\n";
    if (name.startsWith("/")) continue;
    const targets = [...value.slice(start, end).matchAll(TARGET)].map((match) => match[1] ?? match[2] ?? match[3]).filter(Boolean).join(", ");
    if (name === "a") link = targets;
    else if (targets) result += ` (${targets}) `;
  }
  if (!found) return value;
  result += value.slice(position);
  endLink();
  return decodeEntities(result).replace(/\n{2,}/g, "\n").trim();
}

/** diffWords marks the words that were removed and added. */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.match(/\s+|\S+/g) ?? [];
  const b = after.match(/\s+|\S+/g) ?? [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const parts: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    if (!text) return;
    const last = parts.at(-1);
    if (last?.kind === kind) last.text += text;
    else parts.push({ kind, text });
  };
  push("same", a.slice(0, start).join(""));
  const rows = endA - start;
  const width = endB - start + 1;
  if (rows * width > MAX_CELLS) {
    push("removed", a.slice(start, endA).join(""));
    push("added", b.slice(start, endB).join(""));
  } else {
    // Longest common subsequence, read from the start.
    const common = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = width - 2; j >= 0; j--) {
        common[i * width + j] = a[start + i] === b[start + j]
          ? common[(i + 1) * width + j + 1] + 1
          : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < rows || j < width - 1) {
      if (i < rows && j < width - 1 && a[start + i] === b[start + j]) {
        push("same", a[start + i]);
        i++;
        j++;
      } else if (i < rows && (j === width - 1 || common[(i + 1) * width + j] >= common[i * width + j + 1])) {
        push("removed", a[start + i++]);
      } else {
        push("added", b[start + j++]);
      }
    }
  }
  push("same", a.slice(endA).join(""));
  return parts;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function scalar(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

/** flatten turns nested content into one row per value. */
function flatten(key: string, label: string, value: unknown, rows: VersionValue[]) {
  if (Array.isArray(value)) {
    if (value.every((entry) => entry === null || typeof entry !== "object")) {
      const text = value.map(scalar).join(", ");
      rows.push({ key, label, text, raw: text });
      return;
    }
    value.forEach((entry, index) => flatten(`${key}.${index}`, `${label} [${index + 1}]`, entry, rows));
    return;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    for (const [name, entry] of entries) {
      flatten(`${key}.${name}`, entries.length === 1 ? label : `${label} › ${name}`, entry, rows);
    }
    return;
  }
  const raw = scalar(value);
  rows.push({ key, label, text: plainText(raw), raw });
}

/** objectValues lists the fields in class order, one row per language. */
export function objectValues(data: Record<string, unknown>, fields: ClassField[]): VersionValue[] {
  const rows: VersionValue[] = [];
  const known = new Set(fields.map((field) => field.name));
  for (const field of fields) {
    const label = field.title || field.name;
    const value = data[field.name];
    if (value === undefined) continue;
    if (field.localized && isRecord(value)) {
      for (const language of Object.keys(value).sort()) {
        flatten(`${field.name}.${language}`, `${label} (${language})`, value[language], rows);
      }
    } else {
      flatten(field.name, label, value, rows);
    }
  }
  for (const name of Object.keys(data).filter((entry) => !known.has(entry)).sort()) flatten(name, name, data[name], rows);
  return rows;
}

/** documentValues lists the editables of a page version. */
export function documentValues(editables: Array<{ name: string; data: unknown }>): VersionValue[] {
  const rows: VersionValue[] = [];
  for (const editable of editables) flatten(editable.name, editable.name, editable.data, rows);
  return rows;
}

/** compareValues joins both sides; the order follows the newer one. */
export function compareValues(before: VersionValue[], after: VersionValue[]): CompareRow[] {
  const old = new Map(before.map((row) => [row.key, row]));
  const current = new Set(after.map((row) => row.key));
  const pairs = [
    ...after.map((row) => ({ from: old.get(row.key), to: row as VersionValue | undefined })),
    ...before.filter((row) => !current.has(row.key)).map((row) => ({ from: row as VersionValue | undefined, to: undefined })),
  ];
  return pairs.map(({ from, to }) => {
    const row = (to ?? from)!;
    const changed = (from?.raw ?? "") !== (to?.raw ?? "");
    const left = from?.text ?? "";
    const right = to?.text ?? "";
    return {
      key: row.key,
      label: row.label,
      changed,
      hiddenChange: changed && left === right,
      parts: changed ? diffWords(left, right) : [{ kind: "same" as const, text: right }],
    };
  });
}
