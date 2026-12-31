// TabStrip: the shared tab bar of the studio — used for the
// main workspace tabs and for the sub-tabs inside settings
// pages (SettingsWorkspace), so both behave identically:
// horizontally scrollable (hidden scrollbar, vertical wheel
// scrolls sideways, active tab scrolls into view), drag & drop
// reordering with before/after indicators, dirty markers and
// close buttons. Pinned tabs stay in front of the scrolling ones. As soon
// as tabs are out of view, an arrow at the right lists them. Styling lives
// in _tabs.scss (.tabstrip/.tab).
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";

import { useT } from "../i18n";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { Icon } from "./Icon";
import { bindStripWheel } from "./stripWheel";

export interface TabStripTab {
  key: string;
  label: string;
  tooltip?: string;
  icon?: ReactNode;
  active?: boolean;
  dirty?: boolean;
  closable?: boolean;
  closeLabel?: string;
  pinned?: boolean;
  // Shows the icon without the name; the tooltip and screen readers keep it.
  iconOnly?: boolean;
}

// A tab counts as out of view when this much of it is cut off.
const CUT_OFF = 8;

export function TabStrip({
  tabs,
  onActivate,
  onClose,
  onReorder,
  onContextMenu,
  onUnpin,
  className,
  ariaLabel,
}: {
  tabs: TabStripTab[];
  onActivate: (key: string) => void;
  onClose?: (key: string) => void;
  onReorder?: (fromKey: string, toKey: string, after: boolean) => void;
  onContextMenu?: (key: string, event: MouseEvent) => void;
  /** Releases a pinned tab, which then can be closed like any other. */
  onUnpin?: (key: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const menuWasOpen = useRef(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; after: boolean } | null>(null);
  const activeKey = tabs.find((tab) => tab.active)?.key;

  useEffect(() => bindStripWheel(stripRef.current), []);

  // Compares with the room without the arrow, so the arrow cannot cause
  // itself.
  useLayoutEffect(() => {
    const root = rootRef.current!;
    const strip = stripRef.current!;
    const measure = () => {
      const first = strip.firstElementChild?.getBoundingClientRect();
      const last = strip.lastElementChild?.getBoundingClientRect();
      const room = root.getBoundingClientRect().right - strip.getBoundingClientRect().left;
      setOverflows(!!first && !!last && last.right - first.left > room + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [tabs]);

  const openHiddenTabs = (button: HTMLElement) => {
    const view = stripRef.current!.getBoundingClientRect();
    const hidden = new Set<string | undefined>();
    stripRef.current!.querySelectorAll<HTMLElement>("[data-tab-key]").forEach((element) => {
      const { left, right } = element.getBoundingClientRect();
      if (left < view.left - CUT_OFF || right > view.right + CUT_OFF) hidden.add(element.dataset.tabKey);
    });
    const { right, bottom } = button.getBoundingClientRect();
    setMenu({
      x: right,
      y: bottom + 4,
      items: tabs.filter((tab) => hidden.has(tab.key)).map((tab) => ({
        label: tab.dirty ? `${tab.label} ●` : tab.label,
        icon: tab.icon,
        action: () => onActivate(tab.key),
      })),
    });
  };

  useEffect(() => {
    if (!activeKey) return;
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-tab-key="${CSS.escape(activeKey)}"]`);
    el?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [activeKey]);

  const dragHandlers = (key: string) => onReorder ? {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      setDragKey(key);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", key);
    },
    onDragOver: (event: DragEvent) => {
      if (!dragKey || dragKey === key) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const rect = event.currentTarget.getBoundingClientRect();
      setDropTarget({ key, after: event.clientX > rect.left + rect.width / 2 });
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      if (dragKey && dragKey !== key) {
        onReorder(dragKey, key, dropTarget?.key === key ? dropTarget.after : false);
      }
      setDragKey(null);
      setDropTarget(null);
    },
    onDragEnd: () => {
      setDragKey(null);
      setDropTarget(null);
    },
  } : {};

  const renderTab = (tab: TabStripTab) => (
    <div
      key={tab.key}
      data-tab-key={tab.key}
      role="tab"
      aria-selected={!!tab.active}
      aria-label={tab.iconOnly ? tab.label : undefined}
      title={tab.tooltip || (tab.iconOnly ? tab.label : undefined)}
      className={`tab${tab.active ? " tab-active" : ""}${dropTarget?.key === tab.key ? (dropTarget.after ? " tab-drop-after" : " tab-drop-before") : ""}`}
      onClick={() => onActivate(tab.key)}
      onContextMenu={onContextMenu ? (event) => onContextMenu(tab.key, event) : undefined}
      {...dragHandlers(tab.key)}
    >
      {tab.icon}
      {!tab.iconOnly && <span className="tab-title">{tab.label}</span>}
      {tab.dirty && (
        <span className="tab-dirty" title={t("common.unsaved")}>
          ●
        </span>
      )}
      {tab.pinned && onUnpin ? (
        <button
          type="button"
          className="tab-close tab-unpin"
          aria-label={t("tabs.unpin_tab", { title: tab.label })}
          title={t("tabs.unpin")}
          onClick={(event) => {
            event.stopPropagation();
            onUnpin(tab.key);
          }}
        >
          <Icon name="push_pin" aria-hidden />
        </button>
      ) : tab.closable !== false && onClose && (
        <button
          type="button"
          className="tab-close"
          aria-label={tab.closeLabel ?? t("tabs.close_tab", { title: tab.label })}
          onClick={(event) => {
            event.stopPropagation();
            onClose(tab.key);
          }}
        >
          <Icon name="close" aria-hidden />
        </button>
      )}
    </div>
  );
  const pinned = tabs.filter((tab) => tab.pinned);

  return (
    <div ref={rootRef} className={`tabstrip${className ? ` ${className}` : ""}`} role="tablist" aria-label={ariaLabel}>
      {pinned.length > 0 && <div className="tabstrip-pinned" role="presentation">{pinned.map(renderTab)}</div>}
      <div ref={stripRef} className="tabstrip-scroll" role="presentation">
        {tabs.filter((tab) => !tab.pinned).map(renderTab)}
      </div>
      {overflows && (
        <button
          type="button"
          className="tabstrip-more"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          aria-label={t("tabs.hidden")}
          title={t("tabs.hidden")}
          // The same press closes an open menu first.
          onPointerDown={() => { menuWasOpen.current = menu !== null; }}
          onClick={(event) => {
            if (menuWasOpen.current) menuWasOpen.current = false;
            else openHiddenTabs(event.currentTarget);
          }}
        >
          <Icon name="keyboard_arrow_down" aria-hidden />
        </button>
      )}
      {menu && <TreeContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
