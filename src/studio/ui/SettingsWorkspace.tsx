// SettingsWorkspace: the shared layout of the settings areas
// (image/video thumbnails, classes, ...), modeled on the ReferenceCMS
// settings pages: a searchable grouped list on the left, the
// opened items as sub-tabs above the editor on the right, and a
// bottom bar with reload (left) + create and the save actions
// (right). Sub-tabs live INSIDE the page — opening an item never
// creates a main workspace tab. Item state (drafts, form data)
// stays in the hosting page; this component only owns layout,
// search/filter and the open/close bookkeeping (useSettingsTabs).
import { useMemo, useRef, useState, type ReactNode } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";
import { groupByGroupName } from "../features/schema/classGroups";
import { TabStrip } from "./TabStrip";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";

export type SettingsTabId = string | number;

export interface SettingsWorkspaceItem {
  id: SettingsTabId;
  label: string;
  group?: string;
  icon?: string | ReactNode;
}

/** Open/close bookkeeping for the sub-tabs of a SettingsWorkspace. */
export function useSettingsTabs(initial: SettingsTabId | null) {
  const [openIds, setOpenIds] = useState<SettingsTabId[]>(initial === null ? [] : [initial]);
  const [activeId, setActiveId] = useState<SettingsTabId | null>(initial);
  const openIdsRef = useRef<SettingsTabId[]>(openIds);
  const activeRef = useRef<SettingsTabId | null>(activeId);

  const applyOpen = (next: SettingsTabId[]) => {
    openIdsRef.current = next;
    setOpenIds(next);
  };
  const applyActive = (next: SettingsTabId | null) => {
    activeRef.current = next;
    setActiveId(next);
  };

  const select = (id: SettingsTabId) => {
    if (!openIdsRef.current.some((candidate) => String(candidate) === String(id))) {
      applyOpen([...openIdsRef.current, id]);
    }
    applyActive(id);
  };

  const close = (id: SettingsTabId) => {
    const remaining = openIdsRef.current.filter((candidate) => String(candidate) !== String(id));
    applyOpen(remaining);
    if (activeRef.current !== null && String(activeRef.current) === String(id)) {
      applyActive(remaining.length > 0 ? remaining[remaining.length - 1] : null);
    }
  };

  const reorder = (fromId: SettingsTabId, toId: SettingsTabId, after: boolean) => {
    const current = openIdsRef.current;
    const fromIndex = current.findIndex((candidate) => String(candidate) === String(fromId));
    if (fromIndex < 0 || String(fromId) === String(toId)) return;
    const next = [...current];
    const [moved] = next.splice(fromIndex, 1);
    const toIndex = next.findIndex((candidate) => String(candidate) === String(toId));
    if (toIndex < 0) return;
    next.splice(toIndex + (after ? 1 : 0), 0, moved);
    applyOpen(next);
  };

  return { openIds, activeId, select, close, reorder, setActiveId: applyActive };
}

export function SettingsWorkspace({
  items,
  activeId,
  openIds,
  onSelect,
  onClose,
  onReorder,
  itemMenu,
  onCreate,
  createLabel,
  onReload,
  reloadDisabled,
  footerActions,
  children,
}: {
  items: SettingsWorkspaceItem[];
  activeId: SettingsTabId | null;
  openIds: SettingsTabId[];
  onSelect: (id: SettingsTabId) => void;
  onClose: (id: SettingsTabId) => void;
  onReorder?: (fromId: SettingsTabId, toId: SettingsTabId, after: boolean) => void;
  itemMenu?: (item: SettingsWorkspaceItem) => MenuItem[];
  onCreate: () => void;
  createLabel: string;
  onReload?: () => void;
  reloadDisabled?: boolean;
  footerActions?: ReactNode;
  children: (activeId: SettingsTabId | null, openIds: SettingsTabId[]) => ReactNode;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: SettingsWorkspaceItem } | null>(null);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? items.filter((item) => item.label.toLowerCase().includes(term)) : items;
  }, [items, query]);

  const groups = useMemo(
    () => groupByGroupName(filtered, (item) => item.group ?? "", (item) => item.label),
    [filtered],
  );

  const labelOf = (id: SettingsTabId) => {
    if (String(id) === "new") return createLabel;
    return items.find((item) => String(item.id) === String(id))?.label ?? String(id);
  };

  const iconOf = (id: SettingsTabId) => items.find((item) => String(item.id) === String(id))?.icon;

  const toggleGroup = (name: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  return (
    <div className="settings-workspace">
      <div className="settings-workspace-main">
        <aside className="settings-workspace-list">
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
          <nav aria-label={t("common.search")}>
            {groups.map((group) => {
              const collapsed = collapsedGroups.has(group.name);
              return (
                <div key={group.name || "__ungrouped"} className="admin-module-group">
                  {group.name && (
                    <button
                      type="button"
                      className="tree-label admin-module-group-toggle"
                      aria-expanded={!collapsed}
                      onClick={() => toggleGroup(group.name)}
                    >
                      <span className="material-symbol tree-toggle-icon" aria-hidden="true">{collapsed ? "chevron_right" : "expand_more"}</span>
                      <span>{group.name}</span>
                      <span className="hint">({group.items.length})</span>
                    </button>
                  )}
                  {!collapsed && group.items.map((item) => (
                    <button
                      key={String(item.id)}
                      type="button"
                      className={`settings-workspace-item${activeId !== null && String(activeId) === String(item.id) ? " active" : ""}`}
                      aria-current={activeId !== null && String(activeId) === String(item.id) ? "page" : undefined}
                      onClick={() => onSelect(item.id)}
                      onContextMenu={itemMenu ? (event) => {
                        event.preventDefault();
                        setContextMenu({ x: event.clientX, y: event.clientY, item });
                      } : undefined}
                    >
                      {typeof item.icon === "string" ? <Icon name={item.icon} aria-hidden /> : item.icon}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              );
            })}
            {filtered.length === 0 && <p className="hint">{t("layout.sidebar_empty")}</p>}
          </nav>
        </aside>
        <section className="settings-workspace-content">
          <TabStrip
            className="settings-workspace-subtabs"
            tabs={openIds.map((id) => ({
              key: String(id),
              label: labelOf(id),
              icon: (() => { const iconValue = iconOf(id); return typeof iconValue === "string" ? <Icon name={iconValue} aria-hidden /> : iconValue; })(),
              active: activeId !== null && String(activeId) === String(id),
            }))}
            onActivate={(key) => {
              const found = openIds.find((candidate) => String(candidate) === key);
              if (found !== undefined) onSelect(found);
            }}
            onClose={(key) => {
              const found = openIds.find((candidate) => String(candidate) === key);
              if (found !== undefined) onClose(found);
            }}
            onReorder={onReorder ? (fromKey, toKey, after) => {
              const fromId = openIds.find((candidate) => String(candidate) === fromKey);
              const toId = openIds.find((candidate) => String(candidate) === toKey);
              if (fromId !== undefined && toId !== undefined) onReorder(fromId, toId, after);
            } : undefined}
          />
          <div className="settings-workspace-body">{children(activeId, openIds)}</div>
        </section>
      </div>
      {contextMenu && itemMenu && (
        <TreeContextMenu x={contextMenu.x} y={contextMenu.y} items={itemMenu(contextMenu.item)} onClose={() => setContextMenu(null)} />
      )}
      <div className="settings-workspace-footer">
        <div className="settings-workspace-footer-left">
          {onReload && (
            <button
              type="button"
              className="document-footer-reload"
              aria-label={t("common.reload")}
              title={t("common.reload")}
              disabled={reloadDisabled}
              onClick={onReload}
            >
              <Icon name="refresh" aria-hidden />
            </button>
          )}
          <button type="button" onClick={onCreate}>
            <Icon name="add" aria-hidden /> {createLabel}
          </button>
        </div>
        <div className="settings-workspace-footer-actions">{footerActions}</div>
      </div>
    </div>
  );
}
