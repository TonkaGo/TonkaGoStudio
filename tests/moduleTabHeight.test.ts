import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The module-tab height chain is pure CSS/markup wiring: module tabs
// must get the same fill treatment as plugin tabs
// (.workspace-plugin > .tab-content-plugin), otherwise the bundle
// iframe (fixed minHeight 65vh) clips at the bottom of the tab.
const root = join(import.meta.dir, "..");

describe("module tab full-height wiring", () => {
  const workspace = readFileSync(
    join(root, "src/studio/workspace/WorkspaceTabs.tsx"),
    "utf8",
  );
  const pluginScss = readFileSync(
    join(root, "src/styles/components/_plugin.scss"),
    "utf8",
  );

  it("applies workspace-plugin/tab-content-plugin to module tabs too", () => {
    expect(workspace).toContain('active?.kind === "plugin" || active?.kind === "module" ? " workspace-plugin"');
    expect(workspace).toContain('active?.kind === "plugin" || active?.kind === "module" ? " tab-content-plugin"');
  });

  it("fills the module tab column and stretches the panel iframe", () => {
    expect(pluginScss).toContain(".module-tab {");
    expect(pluginScss).toContain('> [role="tabpanel"]');
    expect(pluginScss).toContain("> iframe");
    expect(pluginScss).toContain("flex: 1;");
    expect(pluginScss).toContain("height: 100%;");
    expect(pluginScss).toContain("min-height: 0;");
  });
});
