// Builds /admin/plugin-ui.css: the studio design for bundle pages
// (plugin iframes). Runs after `vite build` (which empties dist/) and
// writes dist/plugin-ui.css plus the icon font in dist/plugin-ui/.
// The core serves both from the admin dist dir (internal/admin/spa.go).
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as sass from "sass";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist");

export function compilePluginUi() {
  return sass.compile(join(root, "src/styles/plugin-ui.scss"), { style: "compressed" }).css;
}

if (import.meta.main ?? process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(out, "plugin-ui"), { recursive: true });
  writeFileSync(join(out, "plugin-ui.css"), compilePluginUi() + "\n");
  copyFileSync(
    join(root, "src/studio/ui/material-symbols-outlined.woff2"),
    join(out, "plugin-ui/material-symbols-outlined.woff2"),
  );
  // A stable module URL must not import hashed files from a previous
  // deployment. Isolate the iframe runtime from Studio's main entry.
  const { build } = await import("vite");
  await build({
    root, publicDir: false,
    build: {
      outDir: join(out, "plugin-ui"), emptyOutDir: false,
      rollupOptions: {
        input: join(root, "src/studio/pluginUi.tsx"),
        output: { entryFileNames: "controls-v1.js", inlineDynamicImports: true },
      },
    },
  });
}
