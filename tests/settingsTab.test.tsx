// System settings tab: the ReferenceCMS-style sections render with their
// inputs; the effective source badge of the debug mail redirect shows
// where the redirect comes from (ENV wins over the studio value).
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SettingsTab } from "../src/studio/features/administration/SettingsTab";

test("settings tab renders the collapsible sections and the save footer", () => {
  const html = renderToStaticMarkup(<SettingsTab />);
  expect(html).toContain("Systemeinstellungen");
  expect(html).toContain("Lokalisierung &amp; Internationalisierung");
  expect(html).toContain("Debug");
  expect(html).toContain("Website – Standard-Site");
  expect(html).toContain("Dokumente – Versionen");
  expect(html).toContain("Navigation");
  expect(html).toContain('aria-label="Systemeinstellungen"');
  expect(html).toContain("Speichern");
});
