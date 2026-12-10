// Lists all translation keys used in t("...") calls of the Studio and
// prints them as CSV in the import dialect (domain;key;<language>) with
// empty texts, ready to check for missing catalog entries or to import
// as a skeleton. Usage: bun scripts/extract-i18n.mjs [language]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const language = process.argv[2] || "en";
const root = new URL("../src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const call = /(?<![\w.])t\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.)*`)/g;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) yield path;
  }
}

const keyPattern = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){1,2}$/;
const keys = new Set();
const invalid = [];
for (const file of files(root)) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(call)) {
    const raw = match[1];
    const body = raw.slice(1, -1);
    const key = raw[0] === '"' ? JSON.parse(raw) : body.replace(/\\(.)/g, "$1");
    if (!keyPattern.test(key)) invalid.push(`${file}: ${key}`);
    keys.add(key);
  }
}

const cell = (value) => `"${value.replaceAll('"', '""')}"`;
console.log(`domain;key;${language}`);
for (const key of [...keys].sort()) console.log(`studio;${cell(key)};`);
if (invalid.length > 0) {
  console.error(`invalid keys (${invalid.length}):`);
  for (const entry of invalid) console.error(entry);
  process.exitCode = 1;
}
