import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SettingsWorkspace } from "../src/studio/ui/SettingsWorkspace";
import { useI18nStore } from "../src/studio/i18n";

useI18nStore.setState((state) => ({
  language: "de",
  messages: { ...state.messages },
}));

test("settings workspace renders search, grouped list, sub-tabs and footer bar", () => {
  const html = renderToStaticMarkup(
    <SettingsWorkspace
      items={[
        { id: 1, label: "poster", group: "Gallery", icon: "image" },
        { id: 2, label: "thumb" },
      ]}
      activeId={1}
      openIds={[1, "new"]}
      onSelect={() => undefined}
      onClose={() => undefined}
      onCreate={() => undefined}
      createLabel="Neu"
      onReload={() => undefined}
      footerActions={<button type="button">Speichern</button>}
    >
      {() => <p>Editorinhalt</p>}
    </SettingsWorkspace>,
  );
  expect(html).toContain("settings-workspace-list");
  expect(html).toContain("Gallery");
  expect(html).toContain("poster");
  expect(html).toContain("thumb");
  expect(html).toContain("settings-workspace-subtabs");
  expect(html).toContain("Editorinhalt");
  expect(html).toContain("Speichern");
  expect(html).toContain("settings-workspace-footer");
});
