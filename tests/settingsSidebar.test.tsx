import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsSidebar } from "../src/studio/ui/SettingsSidebar";

const sections = [
  { key: "content", label: "Content settings", icon: "tune", content: "content body" },
  { key: "send", label: "Send e-mail", icon: "send", content: "send body" },
];
const extra = <button type="button" aria-label="Eye" />;

// The resize handle reads the window size, which the server render lacks.
function render(open: boolean): string {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { innerWidth: 1200 } });
  try {
    return renderToStaticMarkup(<SettingsSidebar label="Settings" sections={sections} extraButton={extra} open={open} activeSection="send" />);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete (globalThis as Record<string, unknown>).window;
  }
}
const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((match) => match[1]);

test("sections keep their order at the top and the toggle comes last", () => {
  expect(buttons(render(true))).toEqual(["Content settings", "Send e-mail", "Eye", "Close sidebar"]);
  expect(buttons(render(false))).toEqual(["Content settings", "Send e-mail", "Eye", "Open sidebar"]);
});

test("the toggle arrow shows the direction", () => {
  expect(render(true)).toContain(">keyboard_tab<");
  expect(render(false)).toContain(">keyboard_tab_rtl<");
});
