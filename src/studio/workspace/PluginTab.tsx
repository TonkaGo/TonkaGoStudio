import { bindStripWheel } from "../ui/stripWheel";
import { useT } from "../i18n";
import { revealSection } from "../ui/revealSection";

export function PluginTab({ route }: { route: string }) {
  const t = useT();
  // Defense in depth: the iframe only ever loads registered plugin
  // routes on the admin origin. The check runs on the URL the browser
  // will load (dot segments, also percent-encoded, resolved).
  let resolved: URL | null = null;
  try {
    resolved = new URL(route, window.location.origin);
  } catch {
    resolved = null;
  }
  if (
    !resolved
    || resolved.origin !== window.location.origin
    || !resolved.pathname.startsWith("/admin/plugins/")
    || /%2e|%2f|%5c/i.test(route)
  ) {
    return <p role="alert">{t("workspace.invalid_plugin_route")}</p>;
  }
  return (
    <iframe
      className="plugin-tab"
      title="Plugin"
      src={route}
      onLoad={({ currentTarget }) => {
        const doc = currentTarget.contentDocument;
        const strip = doc?.querySelector<HTMLElement>(".page-head .document-subnav");
        if (!strip) return;
        bindStripWheel(strip);
        revealSection(strip.querySelector<HTMLElement>(".document-subnav-item-active"));
      }}
      sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
    />
  );
}
