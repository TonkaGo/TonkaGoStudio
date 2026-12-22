import { expect, test } from "bun:test";

import { availableStyles, BUILTIN_STYLES, contrast, resolveStyle, styleTokens } from "../src/studio/ui/studioStyles";

const own = { key: "acme", name: "Acme", accent: "#0a7d5a" };

test("every computed style is readable in both modes", () => {
  const accents = ["#ffe600", "#ffffff", "#000000", "#ff0000", "#00ffcc", "#1a1aff"].map((accent) => ({ key: accent, name: accent, accent }));
  for (const style of [...BUILTIN_STYLES.filter((entry) => entry.accent), ...accents]) {
    for (const dark of [false, true]) {
      const color = styleTokens(style, dark);
      for (const [text, background] of [
        ["text", "bg"], ["text", "surface-muted"], ["text", "row-selected"], ["text-muted", "surface"], ["text-muted", "bg"],
        ["primary", "surface"], ["primary", "bg"], ["on-primary", "primary"], ["on-primary", "primary-hover"], ["text-inverse", "surface-inverse"],
      ] as const) {
        const ratio = contrast(color[text]!, color[background]!);
        if (ratio < 4.5) throw new Error(`${style.key} ${dark ? "dark" : "light"}: ${text} on ${background} is ${ratio.toFixed(2)}`);
      }
    }
  }
});

test("single colours of a style replace the computed ones", () => {
  const style = { ...own, dark: { bg: "#101815" } };
  expect(styleTokens(style, true).bg).toBe("#101815");
  expect(styleTokens(style, false).bg).not.toBe("#101815");
  expect(styleTokens(BUILTIN_STYLES[0]!, false)).toEqual({});
});

test("the installation adds, replaces and hides styles", () => {
  expect(availableStyles({ styles: [own] }).map((style) => style.key)).toEqual(["acme", ...BUILTIN_STYLES.map((style) => style.key)]);
  expect(availableStyles({ styles: [{ ...own, key: "slate" }] }).filter((style) => style.key === "slate")).toEqual([{ ...own, key: "slate" }]);
  expect(availableStyles({ hide_builtin: true, styles: [own] })).toEqual([own]);
});

test("an unknown choice falls back to the installation", () => {
  expect(resolveStyle(null, undefined).key).toBe("tonkago");
  expect(resolveStyle({ default: "slate" }, "removed").key).toBe("slate");
  expect(resolveStyle({ hide_builtin: true, styles: [own] }, "slate").key).toBe("acme");
});
