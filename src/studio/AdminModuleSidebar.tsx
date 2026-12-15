import { useT } from "./i18n";
import { useCallback, useEffect, useState } from "react";


import * as api from "../api/endpoints";



import type { Class } from "../api/types";
import { messageOf } from "./shared/messages";
import { FlagIcon } from "./ui/FlagIcon";
import { Icon } from "./ui/Icon";

import { groupClasses, groupNameOfClass } from "./features/schema/classGroups";
import { useOpenTab } from "./workspace/tabRoutes";
import type { TabKind } from "./workspace/tabsStore";

interface Props {
  kind: TabKind;
  refValue: number | string;
}

export function AdminModuleSidebar({ kind, refValue }: Props) {
  const t = useT();
  const openTab = useOpenTab();
  const [classes, setClasses] = useState<Class[]>([]);
  // Collapsed class groups in the sidebar (by group name); the
  // group of the open class starts expanded.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      switch (kind) {
        case "class":
        case "class-list":
          setClasses(await api.listClasses());
          break;
      }
    } catch (err) {
      setError(messageOf(err));
    }
  }, [kind]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (kind !== "class" && kind !== "class-list") {
      return;
    }
    const activeGroup = groupNameOfClass(classes, refValue);
    setCollapsedGroups((current) => {
      if (!current.has(activeGroup)) {
        return current;
      }
      const next = new Set(current);
      next.delete(activeGroup);
      return next;
    });
  }, [kind, classes, refValue]);

  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("tonkago:tree-changed", refresh);
    return () => window.removeEventListener("tonkago:tree-changed", refresh);
  }, [load]);

  const open = (target: { kind: TabKind; title: string; ref: number | string }) => {
    openTab(target);
  };

  let title = "";
  let items: Array<{ label: string; icon: string; flagCode?: string; target: { kind: TabKind; title: string; ref: number | string }; active: boolean }> = [];
  let createTarget: { kind: TabKind; title: string; ref: number | string } | null = null;

  if (kind === "class" || kind === "class-list") {
    title = "Klassen";
    createTarget = { kind: "class", title: t("classes.new"), ref: 0 };
    items = classes.map((item) => ({
      label: item.name,
      icon: "category",
      target: { kind: "class", title: item.name, ref: item.id },
      active: kind === "class" && String(refValue) === String(item.id),
    }));
  }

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

  if (!title) {
    return null;
  }

  return (
    <aside className="studio-tree admin-module-sidebar" aria-label={`${title} Navigation`}>
      <header className="admin-module-sidebar-header">
        <h2>{title}</h2>
        {createTarget && (
          <button
            type="button"
            className="admin-module-create"
            aria-label={createTarget.title}
            title={createTarget.title}
            onClick={() => open(createTarget)}
          >
            <Icon name="add" aria-hidden />
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      <nav aria-label={title}>
        {(kind === "class" || kind === "class-list") && groupClasses(classes).map((group) => {
          const collapsed = collapsedGroups.has(group.name);
          const toggle = () => toggleGroup(group.name);
          return (
            <div key={group.name || "__ungrouped"} className="admin-module-group">
              {group.name && (
                <button
                  type="button"
                  className="tree-label admin-module-group-toggle"
                  aria-expanded={!collapsed}
                  onClick={toggle}
                >
                  <span className="material-symbol tree-toggle-icon" aria-hidden="true">{collapsed ? "chevron_right" : "expand_more"}</span>
                  <span>{group.name}</span>
                  <span className="hint">({group.classes.length})</span>
                </button>
              )}
              {!collapsed && group.classes.map((item) => (
                <button
                  key={`class:${item.id}`}
                  type="button"
                  className={`tree-label admin-module-item${kind === "class" && String(refValue) === String(item.id) ? " admin-module-item-active" : ""}`}
                  aria-current={kind === "class" && String(refValue) === String(item.id) ? "page" : undefined}
                  onClick={() => open({ kind: "class", title: item.name, ref: item.id })}
                >
                  <span className="material-symbol" aria-hidden="true">{item.icon || "category"}</span>
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          );
        })}
        {!(kind === "class" || kind === "class-list") && items.map((item) => (
          <button
            key={`${item.target.kind}:${item.target.ref}`}
            type="button"
            className={`tree-label admin-module-item${item.active ? " admin-module-item-active" : ""}`}
            aria-current={item.active ? "page" : undefined}
            onClick={() => open(item.target)}
          >
            {item.flagCode ? <FlagIcon code={item.flagCode} /> : <span className="material-symbol" aria-hidden="true">{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        ))}
        {!error && !(kind === "class" || kind === "class-list" || kind === "thumbnails" || kind === "video-thumbnails") && items.length === 0 && <p className="tree-empty">{t("layout.sidebar_empty")}</p>}
        {!error && (kind === "class" || kind === "class-list") && classes.length === 0 && <p className="tree-empty">{t("layout.sidebar_empty")}</p>}
      </nav>
    </aside>
  );
}
