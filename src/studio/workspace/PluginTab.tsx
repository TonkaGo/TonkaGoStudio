import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { useT } from "../i18n";
import { revealSection } from "../ui/revealSection";
import { bindStripTooltip } from "../ui/stripTooltip";
import { bindStripWheel } from "../ui/stripWheel";
import { bundleOf, readPluginPage } from "./pluginPage";
import { studioPath } from "./tabRoutes";
import { useTabsStore } from "./tabsStore";

// Defense in depth: the iframe only ever loads registered plugin
// routes on the admin origin. The check runs on the URL the browser
// will load (dot segments, also percent-encoded, resolved).
function isPluginRoute(route: string): boolean {
  let resolved: URL;
  try {
    resolved = new URL(route, window.location.origin);
  } catch {
    return false;
  }
  return resolved.origin === window.location.origin
    && resolved.pathname.startsWith("/admin/plugins/")
    && !/%2e|%2f|%5c/i.test(route);
}

export function PluginTab({ route }: { route: string }) {
  const t = useT();
  if (!isPluginRoute(route)) {
    return <p role="alert">{t("workspace.invalid_plugin_route")}</p>;
  }
  return <PluginFrame key={bundleOf(route)} route={route} />;
}

// One frame for all sections of a bundle. The Studio changes the section, so
// that every step has its own URL and exactly one entry in the history.
function PluginFrame({ route }: { route: string }) {
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [first] = useState(route);
  const shown = useRef(route);
  useEffect(() => {
    if (shown.current === route) return;
    shown.current = route;
    frame.current?.contentWindow?.location.replace(route);
  }, [route]);

  const moveTab = (next: string, title: string, replace: boolean) => {
    const from = `plugin:${shown.current}`;
    const store = useTabsStore.getState();
    const active = store.activeKey === from;
    store.moveTo(from, next, title || store.tabs.find((tab) => tab.key === from)?.title || next);
    if (active && from !== `plugin:${next}`) navigate(studioPath({ kind: "plugin", ref: next }), { replace });
  };

  const onLoad = () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    const strip = doc.querySelector<HTMLElement>(".document-subnav");
    if (strip) {
      bindStripWheel(strip);
      bindStripTooltip(strip);
      revealSection(strip.querySelector<HTMLElement>(".document-subnav-item-active"));
      strip.addEventListener("click", (event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
        if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const next = link.pathname.replace(/\/+$/, "");
        if (link.search || link.origin !== window.location.origin || !isPluginRoute(next)) return;
        event.preventDefault();
        moveTab(next, "", false);
      });
    }
    const page = readPluginPage(doc.location.pathname, doc);
    if (!page) return;
    // A query belongs to the page and is no other route.
    if (page.route === shown.current.split(/[?#]/)[0].replace(/\/+$/, "")) {
      moveTab(shown.current, page.title, true);
      return;
    }
    // Any other link in the page: the frame already added its history entry.
    moveTab(page.route, page.title, true);
    shown.current = page.route;
  };

  return (
    <iframe
      ref={frame}
      className="plugin-tab"
      title="Plugin"
      src={first}
      onLoad={onLoad}
      sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
    />
  );
}
