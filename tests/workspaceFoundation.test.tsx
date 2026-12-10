import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ActionFooter } from "../src/studio/ui/ActionFooter";
import { pathForTab, tabFromPath } from "../src/studio/workspace/tabRoutes";
import { PluginTab } from "../src/studio/workspace/PluginTab";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.actions": "Aktionen",
    "common.save": "Speichern",
    "schema.tab": "Tab",
  },
}));

test("shared action footer keeps information and actions in their respective regions", () => {
  const html = renderToStaticMarkup(
    <ActionFooter label="Aktionen" info={<strong>Beispiel</strong>}>
      <button type="button">Speichern</button>
    </ActionFooter>,
  );
  expect(html).toContain('aria-label="Aktionen"');
  expect(html).toContain('<div class="studio-action-info"><strong>Beispiel</strong></div>');
  expect(html).toContain('<div class="studio-toolbar-actions"><button type="button">Speichern</button></div>');
});

test("plugin routes reopen in their own workspace with the original iframe route", () => {
  const route = "/admin/plugins/example/settings";
  const workspaceRoute = pathForTab({ kind: "plugin", ref: route });
  const target = tabFromPath(workspaceRoute);
  expect(target).toEqual({ kind: "plugin", ref: route, title: "example / settings" });
  expect(workspaceRoute).toBe("/admin/plugin-view/%2Fadmin%2Fplugins%2Fexample%2Fsettings");
  expect(tabFromPath(workspaceRoute.replace("/admin", ""))).toEqual(target);
  expect(tabFromPath("/admin/documents/12")).toEqual(tabFromPath("/documents/12"));

  const html = renderToStaticMarkup(<PluginTab route={route} />);
  expect(html).toContain('class="plugin-tab"');
  expect(html).toContain(`src="${route}"`);
  expect(html).toContain('sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"');
});
