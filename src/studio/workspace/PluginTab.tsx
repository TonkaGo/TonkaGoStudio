export function PluginTab({ route }: { route: string }) {
  // Defense in depth: the iframe only ever loads registered plugin
  // routes on the admin origin.
  if (!route.startsWith("/admin/plugins/")) {
    return <p role="alert">Ungültige Plugin-Route.</p>;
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
