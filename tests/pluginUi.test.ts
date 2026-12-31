import { describe, expect, test } from "bun:test";
import { compilePluginUi } from "../scripts/build-plugin-ui.mjs";

describe("plugin-ui.css", () => {
  const css = compilePluginUi();

  test("carries the studio tokens and the bundle page layer", () => {
    expect(css).toContain("--tonkago-color-primary");
    for (const sel of [
      ".plugin-page",
      ".plugin-body",
      ".plugin-notice",
      ".page-head",
      ".studio-card",
      ".data-grid",
      ".document-subnav-item",
      ".studio-modal",
      "dialog.studio-dialog",
      ".studio-action-footer",
      ".studio-switch",
      ".language-picker-button",
      ".reference-input",
      ".token-row",
      "data-studio-drop",
      "button.primary",
    ]) {
      expect(css).toContain(sel);
    }
  });

  test("ships its own icon font path", () => {
    expect(css).toContain(".material-symbol");
    expect(css).toContain("plugin-ui/material-symbols-outlined.woff2");
    expect(css).not.toContain("../studio/ui/");
  });

  test("leaves the studio shell out", () => {
    expect(css).not.toContain(".app-shell");
  });
});
