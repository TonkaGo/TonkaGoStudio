// Writes dist/version.json with the studio version from package.json.
// Runs after `vite build` (which empties dist/). The core reads this
// file at startup (app.go studioVersion) to compare a bundle's declared
// min_studio against the installed studio and warn when it is older.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "version.json"), JSON.stringify({ version }) + "\n");
console.log("wrote dist/version.json", version);
