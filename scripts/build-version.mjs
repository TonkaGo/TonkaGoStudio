// Writes dist/version.json with the studio version and the lowest core
// version it needs (minCore), both from package.json.
// Runs after `vite build` (which empties dist/). The core reads this
// file (version.go) at startup and in "tonkago version --check" to compare a bundle's declared
// min_studio and min_core with the installed versions.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");
const { version, minCore } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "version.json"), JSON.stringify({ version, min_core: minCore }) + "\n");
console.log("wrote dist/version.json", version);
