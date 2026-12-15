import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { TabStrip } from "../src/studio/ui/TabStrip";
import { useI18nStore } from "../src/studio/i18n";

useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "tabs.close_tab": "Tab {title} schließen",
    "common.unsaved": "Nicht gespeichert",
  },
}));

test("tab strip renders tabs with active, dirty and close affordances", () => {
  const html = renderToStaticMarkup(
    <TabStrip
      tabs={[
        { key: "a", label: "Alpha", active: true },
        { key: "b", label: "Beta", dirty: true },
        { key: "c", label: "Gamma", closable: false },
      ]}
      onActivate={() => undefined}
      onClose={() => undefined}
      onReorder={() => undefined}
    />,
  );
  expect(html).toContain('class="tabstrip"');
  expect(html).toContain('data-tab-key="a"');
  expect(html).toContain("tab-active");
  expect(html).toContain("Alpha");
  expect(html).toContain("tab-dirty");
  expect(html).toContain('aria-label="Tab Alpha schließen"');
  // Gamma is not closable: only two close buttons render.
  expect(html.split("tab-close").length - 1).toBe(2);
});
