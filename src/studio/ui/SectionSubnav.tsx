import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";

import { Icon } from "./Icon";
import { bindStripTooltip } from "./stripTooltip";
import { bindStripWheel } from "./stripWheel";
import { revealSection } from "./revealSection";

export interface SectionNavItem<Key extends string = string> {
  key: Key;
  label: string;
  icon?: string;
}

export interface SectionSubnavProps<Key extends string = string> {
  items: SectionNavItem<Key>[];
  activeKey: Key;
  onSelect: (key: Key) => void;
  ariaLabel: string;
  controlsId?: string;
  showLabels?: "active" | "all";
}

export function SectionSubnav<Key extends string>({
  items,
  activeKey,
  onSelect,
  ariaLabel,
  controlsId,
  showLabels = "active",
}: SectionSubnavProps<Key>) {
  const stripRef = useRef<HTMLElement>(null);
  useEffect(() => bindStripWheel(stripRef.current), []);
  useEffect(() => bindStripTooltip(stripRef.current), []);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useLayoutEffect(() => {
    revealSection(tabRefs.current[items.findIndex(item => item.key === activeKey)] ?? null);
  }, [activeKey, items.length]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length === 0) return;
    let target = index;
    if (event.key === "ArrowRight") target = (index + 1) % items.length;
    else if (event.key === "ArrowLeft") target = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = items.length - 1;
    else return;
    event.preventDefault();
    onSelect(items[target].key);
    tabRefs.current[target]?.focus();
  };

  return (
    <nav
      ref={stripRef}
      className={`document-subnav${showLabels === "all" ? " document-subnav-labels-all" : ""}`}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item, index) => (
        <button
          key={item.key}
          type="button"
          id={controlsId ? `${controlsId}-tab-${index}` : undefined}
          role="tab"
          aria-selected={activeKey === item.key}
          aria-controls={controlsId}
          aria-label={item.label}
          tabIndex={activeKey === item.key ? 0 : -1}
          className={`document-subnav-item${activeKey === item.key ? " document-subnav-item-active" : ""}`}
          onClick={() => onSelect(item.key)}
          onKeyDown={(event) => handleKeyDown(event, index)}
          ref={(element) => { tabRefs.current[index] = element; }}
        >
          {item.icon && <Icon name={item.icon} />}
          <span className="document-subnav-label">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
