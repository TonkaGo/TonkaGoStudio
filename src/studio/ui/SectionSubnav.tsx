import { Icon } from "./Icon";

export interface SectionNavItem<Key extends string = string> {
  key: Key;
  label: string;
  icon?: string;
}

export function SectionSubnav<Key extends string>({
  items,
  activeKey,
  onSelect,
  ariaLabel,
  controlsId,
  showLabels = "active",
}: {
  items: SectionNavItem<Key>[];
  activeKey: Key;
  onSelect: (key: Key) => void;
  ariaLabel: string;
  controlsId?: string;
  showLabels?: "active" | "all";
}) {
  return (
    <nav
      className={`document-subnav${showLabels === "all" ? " document-subnav-labels-all" : ""}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={activeKey === item.key}
          aria-controls={controlsId}
          aria-label={item.label}
          title={item.label}
          className={`document-subnav-item${activeKey === item.key ? " document-subnav-item-active" : ""}`}
          onClick={() => onSelect(item.key)}
        >
          {item.icon && <Icon name={item.icon} />}
          <span className="document-subnav-label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
