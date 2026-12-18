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
  expect(workspaceRoute).toBe("/admin/plugin-view/example/settings");
  // Bookmarks with the former, fully encoded route keep working.
  expect(tabFromPath("/admin/plugin-view/%2Fadmin%2Fplugins%2Fexample%2Fsettings")).toEqual(target);
  // A query inside the plugin route survives the round trip.
  const withQuery = { kind: "plugin" as const, ref: "/admin/plugins/example/settings?tab=a%20b" };
  expect(tabFromPath(pathForTab(withQuery))?.ref).toBe(withQuery.ref);
  // Foreign targets stay refused.
  expect(tabFromPath("/admin/plugin-view/javascript%3Aalert(1)")?.ref).toBe("/admin/plugins/javascript:alert(1)");
  expect(tabFromPath("/admin/plugin-view/%2F%2Fevil.example%2Fx")).toBeNull();
  expect(tabFromPath(workspaceRoute.replace("/admin", ""))).toEqual(target);
  expect(tabFromPath("/admin/documents/12")).toEqual(tabFromPath("/documents/12"));

  // PluginTab resolves the route against the page origin (no DOM here).
  const scope = globalThis as Record<string, unknown>;
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  scope.window = { location: { origin: "http://localhost:8080" } };
  let html = "";
  try {
    html = renderToStaticMarkup(<PluginTab route={route} />);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete scope.window;
  }
  expect(html).toContain('class="plugin-tab"');
  expect(html).toContain(`src="${route}"`);
  expect(html).toContain('sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"');
});

test("video thumbnail tabs round-trip through their URLs", () => {
  expect(pathForTab({ kind: "video-thumbnails", ref: "new" })).toBe("/admin/video-thumbnails/new");
  expect(pathForTab({ kind: "video-thumbnails", ref: 7 })).toBe("/admin/video-thumbnails/7");
  expect(pathForTab({ kind: "video-thumbnails", ref: 0 })).toBe("/admin/video-thumbnails");

  const created = tabFromPath("/admin/video-thumbnails/new");
  expect(created?.kind).toBe("video-thumbnails");
  expect(created?.ref).toBe("new");

  const existing = tabFromPath("/admin/video-thumbnails/7");
  expect(existing?.kind).toBe("video-thumbnails");
  expect(existing?.ref).toBe(7);

  const list = tabFromPath("/admin/video-thumbnails");
  expect(list?.kind).toBe("video-thumbnails");
  expect(list?.ref).toBe(0);

  // The router strips the /admin basename; parsing must match either way.
  expect(tabFromPath("/video-thumbnails/7")).toEqual(existing);
});
