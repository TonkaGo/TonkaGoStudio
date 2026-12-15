// TabStrip: the shared tab bar of the studio — used for the
// main workspace tabs and for the sub-tabs inside settings
// pages (SettingsWorkspace), so both behave identically:
// horizontally scrollable (hidden scrollbar, vertical wheel
// scrolls sideways, active tab scrolls into view), drag & drop
// reordering with before/after indicators, dirty markers and
// close buttons. Styling lives in _tabs.scss (.tabstrip/.tab).
import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";

export interface TabStripTab {
  key: string;
  label: string;
  icon?: ReactNode;
  active?: boolean;
  dirty?: boolean;
  closable?: boolean;
  closeLabel?: string;
}

export function TabStrip({
  tabs,
  onActivate,
  onClose,
  onReorder,
  onContextMenu,
  className,
  ariaLabel,
}: {
  tabs: TabStripTab[];
  onActivate: (key: string) => void;
  onClose?: (key: string) => void;
  onReorder?: (fromKey: string, toKey: string, after: boolean) => void;
  onContextMenu?: (key: string, event: MouseEvent) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const stripRef = useRef<HTMLDivElement>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ key: string; after: boolean } | null>(null);
  const activeKey = tabs.find((tab) => tab.active)?.key;

  // ReferenceCMS-style strip scrolling: the scrollbar is hidden; the
  // vertical mouse wheel scrolls the strip sideways when it
  // overflows. A native non-passive listener is required — React's
  // delegated wheel handler is passive in Chrome, where
  // preventDefault would silently no-op and the page scrolls instead.
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      el.scrollLeft += delta;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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

  return (
    <div ref={stripRef} className={`tabstrip${className ? ` ${className}` : ""}`} role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <div
          key={tab.key}
          data-tab-key={tab.key}
          role="tab"
          aria-selected={!!tab.active}
          className={`tab${tab.active ? " tab-active" : ""}${dropTarget?.key === tab.key ? (dropTarget.after ? " tab-drop-after" : " tab-drop-before") : ""}`}
          onClick={() => onActivate(tab.key)}
          onContextMenu={onContextMenu ? (event) => onContextMenu(tab.key, event) : undefined}
          {...dragHandlers(tab.key)}
        >
          {tab.icon}
          <span className="tab-title">{tab.label}</span>
          {tab.dirty && (
            <span className="tab-dirty" title={t("common.unsaved")}>
              ●
            </span>
          )}
          {tab.closable !== false && onClose && (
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
      ))}
    </div>
  );
}
