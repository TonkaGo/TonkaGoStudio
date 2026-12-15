import { useT } from "./i18n";
import { useCallback, useEffect, useState } from "react";

import { apiJson } from "../api/client";
import * as api from "../api/endpoints";
import { listFieldCollections, type FieldCollection } from "../api/fieldcollections";
import { listSelectOptions, type SelectOptionList } from "../api/selectoptions";
import { listLanguages, type Language } from "../api/languages";
import type { Class } from "../api/types";
import { messageOf } from "./shared/messages";
import { FlagIcon } from "./ui/FlagIcon";
import { Icon } from "./ui/Icon";
import { languageFlagCode } from "./ui/LanguagePicker";
import { groupByGroupName, groupClasses, groupNameOfClass } from "./features/schema/classGroups";
import { useOpenTab } from "./workspace/tabRoutes";
import type { TabKind } from "./workspace/tabsStore";

interface ThumbnailSummary {
  id: number;
  name: string;
  group?: string;
  group_name?: string;
}

interface Props {
  kind: TabKind;
  refValue: number | string;
}

export function AdminModuleSidebar({ kind, refValue }: Props) {
  const t = useT();
  const openTab = useOpenTab();
  const [classes, setClasses] = useState<Class[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [collections, setCollections] = useState<FieldCollection[]>([]);
  const [optionLists, setOptionLists] = useState<SelectOptionList[]>([]);
  const [thumbnails, setThumbnails] = useState<ThumbnailSummary[]>([]);
  const [videoThumbnails, setVideoThumbnails] = useState<ThumbnailSummary[]>([]);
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
        case "language":
        case "language-list":
          setLanguages(await listLanguages());
          break;
        case "fieldcollections":
          setCollections(await listFieldCollections());
          break;
        case "selectoptions":
          setOptionLists(await listSelectOptions());
          break;
        case "thumbnails":
          setThumbnails(await apiJson<ThumbnailSummary[]>("/thumbnails"));
          break;
        case "video-thumbnails":
          setVideoThumbnails(await apiJson<ThumbnailSummary[]>("/video-thumbnails"));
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
    let activeGroup: string | null = null;
    if (kind === "class" || kind === "class-list") {
      activeGroup = groupNameOfClass(classes, refValue);
    } else if (kind === "thumbnails") {
      activeGroup = (thumbnails.find((item) => String(item.id) === String(refValue))?.group_name
        ?? thumbnails.find((item) => String(item.id) === String(refValue))?.group ?? "").trim();
    } else if (kind === "video-thumbnails") {
      activeGroup = (videoThumbnails.find((item) => String(item.id) === String(refValue))?.group_name
        ?? videoThumbnails.find((item) => String(item.id) === String(refValue))?.group ?? "").trim();
    }
    if (activeGroup === null) {
      return;
    }
    setCollapsedGroups((current) => {
      if (!current.has(activeGroup)) {
        return current;
      }
      const next = new Set(current);
      next.delete(activeGroup);
      return next;
    });
  }, [kind, classes, thumbnails, videoThumbnails, refValue]);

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
  } else if (kind === "language" || kind === "language-list") {
    title = "Sprachen";
    createTarget = { kind: "language", title: t("languages.new"), ref: "" };
    items = languages.map((item) => ({
      label: `${item.name} (${item.code})${item.is_default ? " · Standard" : ""}`,
      icon: "public",
      flagCode: languageFlagCode(item.code),
      target: { kind: "language", title: item.name, ref: item.code },
      active: kind === "language" && String(refValue) === item.code,
    }));
  } else if (kind === "fieldcollections") {
    title = "Feldsammlungen";
    createTarget = { kind: "fieldcollections", title: t("collections.new"), ref: "new" };
    items = collections.map((item) => ({
      label: item.title || item.key,
      icon: "view_list",
      target: { kind: "fieldcollections", title: item.title || item.key, ref: item.key },
      active: String(refValue) === item.key,
    }));
  } else if (kind === "selectoptions") {
    title = t("selectoptions.title");
    createTarget = { kind: "selectoptions", title: t("selectoptions.new"), ref: "new" };
    items = optionLists.map((item) => ({
      label: item.title || item.key,
      icon: "list",
      target: { kind: "selectoptions", title: item.title || item.key, ref: item.key },
      active: String(refValue) === item.key,
    }));
  } else if (kind === "thumbnails") {
    title = t("thumbnails.title");
    createTarget = { kind: "thumbnails", title: t("thumbnails.new"), ref: "new" };
    items = thumbnails.map((item) => ({
      label: item.name,
      icon: "image",
      target: { kind: "thumbnails", title: item.name, ref: item.id },
      active: String(refValue) === String(item.id),
    }));
  } else if (kind === "video-thumbnails") {
    title = t("video_thumbnails.title");
    createTarget = { kind: "video-thumbnails", title: t("video_thumbnails.new"), ref: "new" };
    items = videoThumbnails.map((item) => ({
      label: item.name,
      icon: "movie",
      target: { kind: "video-thumbnails", title: item.name, ref: item.id },
      active: String(refValue) === String(item.id),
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

  const thumbnailGroups = kind === "thumbnails"
    ? groupByGroupName(thumbnails, (item) => item.group_name ?? item.group ?? "", (item) => item.name)
    : kind === "video-thumbnails"
      ? groupByGroupName(videoThumbnails, (item) => item.group_name ?? item.group ?? "", (item) => item.name)
      : [];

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
                  <span className="material-symbol" aria-hidden="true">category</span>
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          );
        })}
        {(kind === "thumbnails" || kind === "video-thumbnails") && thumbnailGroups.map((group) => {
          const collapsed = collapsedGroups.has(group.name);
          const icon = kind === "thumbnails" ? "image" : "movie";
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
                  key={`${kind}:${item.id}`}
                  type="button"
                  className={`tree-label admin-module-item${String(refValue) === String(item.id) ? " admin-module-item-active" : ""}`}
                  aria-current={String(refValue) === String(item.id) ? "page" : undefined}
                  onClick={() => open({ kind, title: item.name, ref: item.id })}
                >
                  <span className="material-symbol" aria-hidden="true">{icon}</span>
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          );
        })}
        {!(kind === "class" || kind === "class-list" || kind === "thumbnails" || kind === "video-thumbnails") && items.map((item) => (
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
        {!error && kind === "thumbnails" && thumbnails.length === 0 && <p className="tree-empty">{t("layout.sidebar_empty")}</p>}
        {!error && kind === "video-thumbnails" && videoThumbnails.length === 0 && <p className="tree-empty">{t("layout.sidebar_empty")}</p>}
        {!error && (kind === "class" || kind === "class-list") && classes.length === 0 && <p className="tree-empty">{t("layout.sidebar_empty")}</p>}
      </nav>
    </aside>
  );
}
