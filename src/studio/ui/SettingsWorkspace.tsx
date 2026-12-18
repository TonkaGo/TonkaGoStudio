// SettingsWorkspace: the shared master/detail layout of the settings
// areas (users, roles, languages, classes, field collections, select
// options, quantity values, image/video thumbnails): the page head
// (icon · title · count · create), a searchable grouped list on the
// left, the opened items as sub-tabs above the editor on the right,
// and the studio action footer (reload + active item on the left,
// page extras + discard/save on the right; Ctrl+S saves). Sub-tabs
// live INSIDE the page — opening an item never creates a main
// workspace tab. Item state (drafts, form data) stays in the hosting
// page's editors; they report their actions through
// useEditorRegistry, this component only owns layout, search/filter
// and the open/close bookkeeping (useSettingsTabs).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useT } from "../i18n";
import { useTabsStore } from "../workspace/tabsStore";
import { ActionFooter } from "./ActionFooter";
import { Icon } from "./Icon";
import { PageHead } from "./PageHead";
import { StudioSearchInput } from "./StudioFormElements";
import { groupByGroupName } from "../features/schema/classGroups";
import { TabStrip } from "./TabStrip";
import { TreeContextMenu, type MenuItem } from "../tree/SidebarSection";
import { ReloadButton } from "./ReloadButton";

export type SettingsTabId = string | number;

export interface SettingsWorkspaceItem {
  id: SettingsTabId;
  label: string;
  group?: string;
  icon?: string | ReactNode;
  /** Secondary info on the right of the list row (pill, count, state). */
  meta?: ReactNode;
}

/** Actions every embedded editor reports to its workspace. */
export interface EditorActionsBase {
  save: () => void;
  discard: () => void;
  busy: boolean;
  dirty?: boolean;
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

/**
 * Registry of the actions the embedded editors report (save, discard,
 * busy, dirty), keyed by sub-tab id. Re-renders the page only when
 * busy/dirty change, mirrors "any editor dirty" onto the main
 * workspace tab and exposes the dirty sub-tab ids for the tab strip.
 */
export function useEditorRegistry<A extends EditorActionsBase>(activeId: SettingsTabId | null) {
  const actionsRef = useRef(new Map<string, A>());
  const [, setTick] = useState(0);

  const register = useCallback(
    (id: SettingsTabId) => (actions: A | null) => {
      const key = String(id);
      const previous = actionsRef.current.get(key);
      if (actions) {
        actionsRef.current.set(key, actions);
      } else {
        actionsRef.current.delete(key);
      }
      if (previous?.busy !== actions?.busy || previous?.dirty !== actions?.dirty || !previous !== !actions) {
        setTick((current) => current + 1);
      }
    },
    [],
  );

  const forget = useCallback((id: SettingsTabId) => {
    actionsRef.current.delete(String(id));
    setTick((current) => current + 1);
  }, []);

  // The registry re-renders its host only when busy/dirty change, so
  // a stored action may hold an outdated closure (e.g. save with the
  // draft of the first keystrokes). Handed-out actions therefore call
  // the latest registered version at invocation time.
  const live = (id: SettingsTabId): A | undefined => {
    const key = String(id);
    const current = actionsRef.current.get(key);
    if (!current) return undefined;
    const wrapped: Record<string, unknown> = { ...(current as object) };
    for (const [name, value] of Object.entries(current as object)) {
      if (typeof value === "function") {
        wrapped[name] = (...args: unknown[]) =>
          (actionsRef.current.get(key) as unknown as Record<string, (...a: unknown[]) => unknown> | undefined)?.[name]?.(...args);
      }
    }
    return wrapped as unknown as A;
  };
  const get = (id: SettingsTabId) => live(id);
  const active = activeId !== null ? live(activeId) : undefined;
  const dirtyIds = [...actionsRef.current.entries()].filter(([, actions]) => actions.dirty).map(([key]) => key);

  const setMainDirty = useTabsStore((state) => state.setDirty);
  const mainTabKey = useTabsStore((state) => state.activeKey);
  const anyDirty = dirtyIds.length > 0;
  useEffect(() => {
    if (mainTabKey) setMainDirty(mainTabKey, anyDirty);
  }, [anyDirty, mainTabKey, setMainDirty]);

  return { register, forget, get, active, dirtyIds };
}

export function SettingsWorkspace({
  title,
  icon,
  items,
  activeId,
  openIds,
  onSelect,
  onClose,
  onReorder,
  itemMenu,
  onCreate,
  createLabel,
  headActions,
  onReload,
  reloadDisabled,
  editorActions,
  dirtyIds,
  footerMenu,
  footerActions,
  emptyHint,
  children,
}: {
  title?: ReactNode;
  icon?: string;
  items: SettingsWorkspaceItem[];
  activeId: SettingsTabId | null;
  openIds: SettingsTabId[];
  onSelect: (id: SettingsTabId) => void;
  onClose: (id: SettingsTabId) => void;
  onReorder?: (fromId: SettingsTabId, toId: SettingsTabId, after: boolean) => void;
  itemMenu?: (item: SettingsWorkspaceItem) => MenuItem[];
  onCreate: () => void;
  createLabel: string;
  /** Extra page actions next to "create" in the head. */
  headActions?: ReactNode;
  onReload?: () => void;
  reloadDisabled?: boolean;
  /** Actions of the active editor: renders discard/save and binds Ctrl+S. */
  editorActions?: EditorActionsBase;
  /** Sub-tabs with unsaved changes (dot marker). */
  dirtyIds?: string[];
  /** "More" menu, placed next to the reload button. */
  footerMenu?: ReactNode;
  /** Page-specific footer actions, placed before discard/save. */
  footerActions?: ReactNode;
  /** Shown in the editor area while no sub-tab is open. */
  emptyHint?: ReactNode;
  children: (activeId: SettingsTabId | null, openIds: SettingsTabId[]) => ReactNode;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: SettingsWorkspaceItem } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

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

  // Ctrl+S / Cmd+S saves the active editor while focus is inside the page.
  const saveRef = useRef(editorActions);
  saveRef.current = editorActions;
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        const actions = saveRef.current;
        if (!actions) return;
        event.preventDefault();
        if (!actions.busy) actions.save();
      }
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, []);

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

  const dirty = new Set(dirtyIds ?? []);
  const activeLabel = activeId !== null ? labelOf(activeId) : null;

  return (
    <div className="settings-workspace" ref={rootRef}>
      <PageHead
        title={title}
        icon={icon}
        meta={t("common.entries_count", { count: items.length })}
        actions={headActions}
      />
      <div className="settings-workspace-main">
        <aside className="settings-workspace-list">
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="button" className="settings-workspace-create" onClick={onCreate}>
            <Icon name="add" aria-hidden /> {createLabel}
          </button>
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
                      <Icon name={collapsed ? "chevron_right" : "expand_more"} className="tree-toggle-icon" aria-hidden />
                      <span>{group.name}</span>
                      <span className="hint">({group.items.length})</span>
                    </button>
                  )}
                  {!collapsed && group.items.map((item) => {
                    const isActive = activeId !== null && String(activeId) === String(item.id);
                    const isOpen = openIds.some((id) => String(id) === String(item.id));
                    return (
                      <button
                        key={String(item.id)}
                        type="button"
                        className={`settings-workspace-item${isActive ? " active" : ""}${isOpen ? " open" : ""}`}
                        aria-current={isActive ? "page" : undefined}
                        onClick={() => onSelect(item.id)}
                        onContextMenu={itemMenu ? (event) => {
                          event.preventDefault();
                          setContextMenu({ x: event.clientX, y: event.clientY, item });
                        } : undefined}
                      >
                        {typeof item.icon === "string" ? <Icon name={item.icon} aria-hidden /> : item.icon}
                        <span className="settings-workspace-item-label">{item.label}</span>
                        {dirty.has(String(item.id)) && <span className="settings-workspace-dirty" aria-hidden="true" />}
                        {item.meta !== undefined && <span className="settings-workspace-item-meta">{item.meta}</span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="studio-empty">
                <Icon name="search_off" aria-hidden />
                <p>{t("layout.sidebar_empty")}</p>
              </div>
            )}
          </nav>
        </aside>
        <section className="settings-workspace-content">
          {openIds.length > 0 && (
            <TabStrip
              className="settings-workspace-subtabs"
              tabs={openIds.map((id) => ({
                key: String(id),
                label: labelOf(id),
                icon: (() => { const iconValue = iconOf(id); return typeof iconValue === "string" ? <Icon name={iconValue} aria-hidden /> : iconValue; })(),
                active: activeId !== null && String(activeId) === String(id),
                dirty: dirty.has(String(id)),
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
          )}
          <div className="settings-workspace-body">
            {openIds.length === 0 ? (
              <div className="studio-empty">
                <Icon name={icon ?? "touch_app"} aria-hidden />
                <strong>{t("common.nothing_open")}</strong>
                {emptyHint && <p>{emptyHint}</p>}
                <button type="button" className="primary" onClick={onCreate}>
                  <Icon name="add" aria-hidden /> {createLabel}
                </button>
              </div>
            ) : (
              children(activeId, openIds)
            )}
          </div>
        </section>
      </div>
      {contextMenu && itemMenu && (
        <TreeContextMenu x={contextMenu.x} y={contextMenu.y} items={itemMenu(contextMenu.item)} onClose={() => setContextMenu(null)} />
      )}
      <ActionFooter
        label={typeof title === "string" ? title : createLabel}
        info={
          <>
            {onReload && <ReloadButton onReload={onReload} disabled={reloadDisabled} dirty={editorActions?.dirty} />}
            {footerMenu}
            {activeLabel && <strong>{activeLabel}</strong>}
            {editorActions?.dirty && <span className="studio-pill is-primary">{t("common.unsaved")}</span>}
          </>
        }
      >
        {footerActions}
        {editorActions && (
          <>
            <button type="button" className="danger" disabled={editorActions.busy} onClick={editorActions.discard}>
              {t("common.discard")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={editorActions.busy}
              onClick={editorActions.save}
              title={`${t("common.save")} (Ctrl+S)`}
            >
              <Icon name="save" aria-hidden /> {t("common.save")}
            </button>
          </>
        )}
      </ActionFooter>
    </div>
  );
}
