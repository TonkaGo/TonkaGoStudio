import { beforeEach, expect, test } from "bun:test";

import { useStudioThemeStore } from "../src/studio/ui/useStudioTheme";

const stored = new Map<string, string>();

beforeEach(() => {
  stored.clear();
  useStudioThemeStore.setState({ dark: {} });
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
  const { setDark } = useStudioThemeStore.getState();
  setDark(5, true);
  setDark(6, false);
  expect(useStudioThemeStore.getState().dark).toEqual({ 5: true, 6: false });
  expect([...stored]).toEqual([["tonkago.studio.dark.5", "1"]]);
  setDark(5, false);
  expect(stored.size).toBe(0);
});

test("blocked storage keeps the choice for the session", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() { throw new Error("blocked"); },
  });
  useStudioThemeStore.getState().setDark(5, true);
  expect(useStudioThemeStore.getState().dark[5]).toBe(true);
});
