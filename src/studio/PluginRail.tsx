import type { PluginRegistration } from "../api/endpoints";
import type { ModuleNavSpec } from "./sdk/sdkStore";
import { Icon } from "./ui/Icon";
import type { StudioTab } from "./workspace/tabsStore";

export interface PluginRailItem {
  key: string;
  label: string;
  icon: string;
  kind: "plugin" | "module";
  ref: string;
}

export function pluginRailItems(plugins: PluginRegistration[], nav: ModuleNavSpec[]): PluginRailItem[] {
  const replaced = new Set(nav.map((entry) => entry.replacesPlugin).filter(Boolean));
  const iframeItems: PluginRailItem[] = plugins
    .filter((plugin) => !replaced.has(plugin.key))
    .flatMap((plugin) => (plugin.navigation ?? [])
      .filter((item) => item.sidebar)
      .map((item) => ({
        key: `plugin:${plugin.key}:${item.key}`,
        label: item.label,
        icon: item.icon || "extension",
        kind: "plugin" as const,
        ref: item.route,
      })));
  const moduleItems: PluginRailItem[] = nav.filter((entry) => entry.sidebar).map((entry) => ({
    key: `module:${entry.key}`,
    label: entry.label,
    icon: entry.icon || "extension",
    kind: "module",
    ref: entry.module,
  }));
  return [...iframeItems, ...moduleItems];
}

export function PluginRail({
  items,
  activeTab,
  onOpen,
}: {
  items: PluginRailItem[];
  activeTab: StudioTab | undefined;
  onOpen: (item: PluginRailItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="studio-rail-group studio-rail-plugins">
      {items.map((item) => {
        const active = activeTab?.kind === item.kind && activeTab.ref === item.ref;
        return (
          <button
            key={item.key}
            type="button"
            className={`studio-rail-button ${active ? "rail-button-active" : ""}`}
            aria-label={item.label}
            title={item.label}
            aria-pressed={active}
            onClick={() => onOpen(item)}
          >
            <Icon name={item.icon} />
          </button>
        );
      })}
    </div>
  );
}
