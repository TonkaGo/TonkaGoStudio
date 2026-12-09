export function PluginTab({ route }: { route: string }) {
  return (
    <iframe
      className="plugin-tab"
      title="Plugin"
      src={route}
      sandbox="allow-same-origin allow-scripts allow-forms allow-downloads"
    />
  );
}
