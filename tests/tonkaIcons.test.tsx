import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TonkaIcon } from "../src/studio/ui/TonkaIcon";
import { getTonkaIcon } from "../src/studio/ui/tonka-icons";
import { LayoutEditor } from "../src/studio/features/documents/LayoutEditor";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "bricks.move_down": "nach unten",
    "bricks.move_up": "nach oben",
    "common.edit": "Bearbeiten",
  },
}));

test("Tonka icons render font ligatures instead of SVG markup", () => {
  const html = renderToStaticMarkup(<TonkaIcon name="pencil" ariaLabel="Bearbeiten" />);
  expect(html).toContain('class="material-symbol"');
  expect(html).toContain('aria-label="Bearbeiten"');
  expect(html).toContain(">edit</span>");
  expect(html).not.toContain("<svg");
  expect(getTonkaIcon("folder-open")).toBe("folder_open");
  expect(getTonkaIcon("not-an-icon")).toBe("not-an-icon");
  expect(getTonkaIcon("more_horiz")).toBe("more_vert");
});

test("brick controls use decorative font icons while keeping accessible button names", () => {
  const html = renderToStaticMarkup(
    <LayoutEditor areas={["main"]} areaData={{ "areas:main": { bricks: [{ id: "1", type: "headline", data: {} }] } }} onChange={() => {}} />,
  );
  expect(html).toContain('aria-label="nach oben"><span class="material-symbol " aria-hidden="true">arrow_upward</span>');
  expect(html).toContain('aria-label="nach unten"><span class="material-symbol " aria-hidden="true">arrow_downward</span>');
  expect(html).not.toContain("↑");
  expect(html).not.toContain("↓");
});
