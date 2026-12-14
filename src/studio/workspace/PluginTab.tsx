import { useT } from "../i18n";

export function PluginTab({ route }: { route: string }) {
  const t = useT();
  // Defense in depth: the iframe only ever loads registered plugin
  // routes on the admin origin.
  if (!route.startsWith("/admin/plugins/")) {
    return <p role="alert">{t("workspace.invalid_plugin_route")}</p>;
  }
  return (
    <iframe
      className="plugin-tab"
      title="Plugin"
      src={route}
      sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
    />
  );
}
