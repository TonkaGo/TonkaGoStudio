import { beforeEach, expect, test } from "bun:test";

import { useStudioThemeStore } from "../src/studio/ui/useStudioTheme";

const stored = new Map<string, string>();

beforeEach(() => {
  stored.clear();
  useStudioThemeStore.setState({ users: {}, config: null });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
  });
});

test("dark mode is kept per user and browser", () => {
  const { change } = useStudioThemeStore.getState();
  change(5, { dark: true });
  change(6, { dark: false });
  expect(useStudioThemeStore.getState().users).toMatchObject({ 5: { dark: true }, 6: { dark: false } });
  expect([...stored]).toEqual([["tonkago.studio.dark.5", "1"]]);
  change(5, { style: "slate" });
  expect(stored.get("tonkago.studio.style.5")).toBe("slate");
  change(5, { dark: false, style: undefined });
  expect(stored.size).toBe(0);
});

test("blocked storage keeps the choice for the session", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() { throw new Error("blocked"); },
  });
  useStudioThemeStore.getState().change(5, { dark: true });
  expect(useStudioThemeStore.getState().users[5]?.dark).toBe(true);
});
