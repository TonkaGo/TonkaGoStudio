// Object tree in the content sidebar: search box, folders and objects
// with lazy children, a right-click context menu (rename, lock, delete,
// create child) and refresh on tree changes. Classes live in the
// Verwaltungsbereich.
import { useT } from "../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as api from "../../api/endpoints";
import type { Class, ObjectNode } from "../../api/types";
import { useAuthStore } from "../auth/authStore";
import { SidebarSection, TreeContextMenu, notifyTreeChanged, useTreeRefresh, useSectionDirty, type MenuItem } from "./SidebarSection";
import { groupClasses } from "../features/schema/classGroups";
import { cutToClipboard, copyToClipboard, pasteFromClipboard } from "./clipboardActions";
import { useClipboardEntry } from "./clipboardStore";
import { CreateObjectModal } from "./CreateObjectModal";
import { useSidebarSearch } from "./sidebarSearch";
import { TreeChildSearch, TreePager, usePagedList, useTreePageSize } from "./treePager";
import { useSdkStore } from "../sdk/sdkStore";
import { messageOf } from "../shared/messages";
import { uiAlert, uiConfirm, uiPrompt } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { useOpenTab } from "../workspace/tabRoutes";
import { takePendingLocate } from "./locate";

interface TreeNodeProps {
  node: ObjectNode;
  parentNode?: ObjectNode | null;
  classes: Class[];
  onReload: () => void;
  locateID?: number | null;
  locateAncestors?: ObjectNode[] | null;
  onLocateHandled?: () => void;
}

// Id of the object whose drag started in this tree; a drop is accepted
// only for that id, so drags from other pages or windows are ignored.
let activeObjectDrag: number | null = null;

function TreeNode({ node, parentNode, classes, onReload, locateID, locateAncestors, onLocateHandled }: TreeNodeProps) {
  const t = useT();
  const [children, setChildren] = useState<ObjectNode[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [createAt, setCreateAt] = useState<{ parentID: number | null; classID: number; parentClassId?: number; folder?: boolean } | null>(null);
  const [createInherited, setCreateInherited] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const pageSize = useTreePageSize();
  const [childQuery, setChildQuery] = useState("");
  const pagedChildren = usePagedList(children ?? [], childQuery, pageSize, (item) => item.key);
  const openTab = useOpenTab();
  const moduleMenus = useSdkStore((state) => state.menus);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const clipboard = useClipboardEntry("object");

  const toggle = () => {
    if (!expanded && children === null) {
      void api.listChildren(node.id).then(setChildren);
    }
    setExpanded(!expanded);
  };

 // Locate (editor-style, mirrors DocumentTree): when the object
  // header button asks for a node, expand only the ancestors on its
  // path (resolved by the tree root from the parent chain), clear
  // the child filter and jump the pager to the next level's page.
  // The target node highlights and scrolls into view.
  const isLocateTarget = locateID != null && locateID === node.id;
  const locateRef = useRef<HTMLLIElement | null>(null);
  const locatePath = useMemo<ObjectNode[]>(() => {
    if (locateID == null || locateID === node.id || !locateAncestors) {
      return [];
    }
    const index = locateAncestors.findIndex((entry) => entry.id === node.id);
    return index >= 0 ? locateAncestors.slice(index + 1) : [];
  }, [locateID, locateAncestors, node.id]);
  const locateChildID = locatePath[0]?.id ?? null;
  useEffect(() => {
    if (locateChildID == null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      if (children === null) {
        const loaded = await api.listChildren(node.id);
        if (cancelled) return;
        setChildren(loaded);
      }
      setExpanded(true);
      setChildQuery("");
      if (locateChildID != null) {
        const page = Math.floor((children ?? []).findIndex((child) => child.id === locateChildID) / pageSize) + 1;
        if (page > 0) {
          pagedChildren.setPage(page);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once per locate request; children/pageSize are inputs to
    // the async load above, the path decides the expansion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locateChildID, node.id]);
  useEffect(() => {
    if (!isLocateTarget) return;
    locateRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    onLocateHandled?.();
  }, [isLocateTarget, onLocateHandled]);

  const reload = useCallback(() => {
    if (expanded) {
      void api.listChildren(node.id).then(setChildren);
    }
    onReload();
  }, [expanded, node.id, onReload]);

  useEffect(reload, [reload]);

  const rename = async () => {
    const newKey = await uiPrompt(t("tree.rename_prompt"), node.key, { title: t("common.rename") });
    if (!newKey || newKey === node.key) {
      return;
    }
    try {
      await api.renameObject(csrfToken ?? "", node.id, newKey);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.rename_failed") });
    }
  };

  const toggleLock = async () => {
    await api.setObjectLocked(csrfToken ?? "", node.id, !node.locked);
    notifyTreeChanged();
  };

  const remove = async () => {
    let message = t("tree.delete_confirm", { path: node.path });
    if (node.type === "folder") {
      try {
        const children = await api.listChildren(node.id);
        if (children.length > 0) {
          message =
            t("tree.delete_confirm_with_children", { path: node.path }) +
            "\n" +
            (children.length === 1 ? t("tree.delete_children_one") : t("tree.delete_children_many", { count: children.length }));
        }
      } catch {
        // Keep the plain confirmation when the child list cannot load.
      }
    }
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await api.deleteObject(csrfToken ?? "", node.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.delete_failed") });
    }
  };

  const reorderInherited = async (direction: -1 | 1) => {
    if (!node.inherit_parent) {
      return;
    }
    try {
      const siblings = node.parent_id === null ? await api.listRoots() : await api.listChildren(node.parent_id);
      const ids = siblings.map((sibling) => sibling.id);
      const index = ids.indexOf(node.id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= ids.length) {
        return;
      }
      [ids[index], ids[target]] = [ids[target], ids[index]];
      await api.reorderObjects(csrfToken ?? "", node.parent_id, ids);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.reorder_failed") });
    }
  };

  // createParentClassId resolves the class of the tree node that becomes
  // the parent of a sibling creation; its class hints at automatic
  // tree inheritance in the create modal.
  const createParentClassId = () => {
    if (node.type !== "object" || node.parent_id === null) {
      return undefined;
    }
    return parentNode && parentNode.id === node.parent_id ? parentNode.class_id ?? undefined : undefined;
  };

  // classMenuItems builds the hover submenu: classes grouped by
  // group_name (titles above), sorted; picking one opens the create
  // modal at the target spot (child of a folder, sibling of an object).
  const classMenuItems = (): MenuItem[] => {
    const rows: MenuItem[] = [];
    rows.push({
      label: t("objects.type_folder"),
      icon: "folder",
      action: () => setCreateAt({
        parentID: node.type === "folder" ? node.id : node.parent_id,
        classID: 0,
        folder: true,
      }),
    });
    rows.push({ label: "", separator: true });
    // Classes grouped by group_name as hover submenus (like
 // Editor): named groups become submenus, ungrouped classes
    // stay flat at the bottom.
    for (const group of groupClasses(classes)) {
      const entries: MenuItem[] = group.classes.map((classRow) => ({
        label: classRow.name,
        action: () => setCreateAt({
          parentID: node.type === "folder" ? node.id : node.parent_id,
          classID: classRow.id,
          parentClassId: createParentClassId(),
        }),
      }));
      if (group.name) {
        rows.push({ label: group.name, icon: "folder_open", children: entries });
      } else {
        rows.push(...entries);
      }
    }
    if (rows.length <= 2) {
      rows.push({ label: t("tree.no_classes"), heading: true });
    }
    return rows;
  };

  const items: MenuItem[] = [];
  items.push({ label: t("tree.create_object"), icon: "add", children: classMenuItems() });
  const canPasteHere = clipboard != null && node.type === "folder";
  items.push(
    { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("object", node.id, node.key || node.path) },
    { label: t("tree.cut"), icon: "content_cut", action: () => cutToClipboard("object", node.id, node.key || node.path) },
    {
      label: t("tree.paste"),
      icon: "content_paste",
      disabled: !canPasteHere,
      action: () => void pasteFromClipboard(csrfToken ?? "", "object", node.id),
    },
    { label: "", separator: true },
  );
  const advanced: MenuItem[] = [];
  const inheritable = node.type === "object" && classes.some((row) => row.id === node.class_id && row.definition.allow_inheritance);
  if (inheritable) {
    advanced.push({ label: t("tree.create_inherited"), icon: "subdirectory_arrow_left", action: () => setCreateInherited(true) });
  }
  if (node.type === "folder") {
    advanced.push({ label: t("tree.open_object_grid"), icon: "grid_view", action: () => openTab({ kind: "object-grid", title: node.key, ref: node.id }) });
  }
  if (node.inherit_parent) {
    advanced.push(
      { label: t("tree.reorder_up"), icon: "arrow_upward", action: () => void reorderInherited(-1) },
      { label: t("tree.reorder_down"), icon: "arrow_downward", action: () => void reorderInherited(1) },
    );
  }
  if (advanced.length > 0) {
    items.push({ label: t("tree.advanced"), icon: "settings", children: advanced }, { label: "", separator: true });
  }
  items.push(
    { label: t("common.rename"), icon: "edit", action: () => void rename() },
    {
      label: node.locked ? "Sperre aufheben" : "Sperren (Schreibschutz)",
      icon: node.locked ? "lock_open" : "lock",
      action: () => void toggleLock(),
    },
    { label: "", separator: true },
    { label: t("common.delete"), icon: "delete", action: () => void remove(), danger: true },
  );
  // Native studio module menu items (bundle registrations via the SDK).
  for (const spec of moduleMenus) {
    if (spec.kind !== "object") {
      continue;
    }
    items.push({
      label: spec.label,
      action: () => spec.action({ id: node.id, key: node.key, path: node.path, type: node.type }),
    });
  }

  const drop = async (sourceId: number) => {
    if (sourceId === node.id) {
      return;
    }
    try {
      await api.moveObject(csrfToken ?? "", sourceId, node.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.move_failed") });
    }
  };

  return (
    <li
      ref={locateRef}
      className={isLocateTarget ? "tree-locate-target" : undefined}
      onDragOver={(event) => {
        if (node.type === "folder" && activeObjectDrag !== null) {
          event.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        if (node.type === "folder") {
          event.preventDefault();
          setDragOver(false);
          // Only a drag started in this studio window counts: a foreign
          // page can put any id into dataTransfer.
          const sourceId = Number(event.dataTransfer.getData("text/tonkago-object"));
          if (sourceId && sourceId === activeObjectDrag) {
            activeObjectDrag = null;
            void drop(sourceId);
          }
        }
      }}
    >
      <div className={`tree-row ${dragOver ? "tree-drag-over" : ""}`}>
        {(node.child_count ?? 0) > 0 || (expanded && children !== null && children.length > 0) ? (
          <button type="button" className="tree-toggle" onClick={toggle} aria-expanded={expanded} aria-label={`${node.key} ${expanded ? t("tree.collapse") : t("tree.expand")}`}>
            <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
          </button>
        ) : <span className="tree-toggle" aria-hidden="true" />}
        <button
          type="button"
          draggable={!node.locked && !node.inherit_parent}
          onDragStart={(event) => {
            event.dataTransfer.setData("text/tonkago-object", String(node.id));
            event.dataTransfer.effectAllowed = "copyMove";
            activeObjectDrag = node.id;
          }}
          onDragEnd={() => {
            activeObjectDrag = null;
          }}
          className={`tree-label ${node.locked ? "tree-locked" : ""}`}
          title={node.inherit_parent ? t("tree.inherit_hint") : node.path || node.key}
          onClick={() => openTab({ kind: "object", title: node.path, ref: node.id })}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          {node.inherit_parent ? (
            <span className="tree-inherited-icon" title={t("tree.inherit_hint")}><Icon name="subdirectory_arrow_right" /></span>
          ) : (
            <Icon name={node.type === "folder" ? "folder" : "description"} />
          )} <span className="tree-node-name">{node.key}</span>
          {node.published && <span className="tree-published">●</span>}
          {node.locked && <span className="tree-lock-icon" title={t("tree.locked")}><Icon name="lock" /></span>}
        </button>
        <button
          type="button"
          className="tree-row-more"
          aria-label={t("common.actions")}
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            setMenu({ x: rect.left, y: rect.bottom });
          }}
        >
          <Icon name="more_vert" aria-hidden />
        </button>
      </div>
      {expanded && children !== null && (
        <>
          {(pagedChildren.pages > 1 || childQuery !== "") && (
            <TreeChildSearch name={node.key} value={childQuery} onChange={setChildQuery} />
          )}
          <ul>
            {pagedChildren.visible.map((child) => (
              <TreeNode
                key={child.id}
                node={child}
                parentNode={node}
                classes={classes}
                onReload={onReload}
                locateID={locateID}
                locateAncestors={locatePath.length > 0 ? locatePath : locateAncestors}
                onLocateHandled={onLocateHandled}
              />
            ))}
          </ul>
          <TreePager page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
        </>
      )}
      {menu && <TreeContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />}
      {createAt !== null && (
        <CreateObjectModal parentID={createAt.parentID} parentPath={node.type === "folder" ? node.path : parentNode?.path} initialClassId={createAt.classID} parentClassId={createAt.parentClassId} folder={createAt.folder} onClose={() => setCreateAt(null)} />
      )}
      {createInherited && (
        <CreateObjectModal parentID={node.id} inheritParent onClose={() => setCreateInherited(false)} />
      )}
    </li>
  );
}

export function ObjectTree() {
  const t = useT();
  const [roots, setRoots] = useState<ObjectNode[]>([]);
  const query = useSidebarSearch((state) => state.query);
  const objectsDirty = useSectionDirty(["object"]);
  const [results, setResults] = useState<api.SearchResult | null>(null);
  const [classes, setClasses] = useState<Class[]>([]);
  const [createAt, setCreateAt] = useState<number | null | "root">(null);
  const openTab = useOpenTab();
  const pageSize = useTreePageSize();
  const pagedHits = usePagedList(results?.objects ?? [], "", pageSize);
 // Locate request from the object header (editor-style): the
  // ancestor chain is resolved here once, then threaded down.
  const [locateID, setLocateID] = useState<number | null>(null);
  const [locateAncestors, setLocateAncestors] = useState<ObjectNode[] | null>(null);
  useEffect(() => {
    const onLocate = (event: Event) => {
      takePendingLocate("object");
      const id = Number((event as CustomEvent<{ id?: number }>).detail?.id);
      if (!Number.isInteger(id) || id <= 0) {
        return;
      }
      void (async () => {
        const chain: ObjectNode[] = [];
        let cursor: number | null = id;
        const seen = new Set<number>();
        while (cursor !== null && cursor > 0 && !seen.has(cursor)) {
          seen.add(cursor);
          const current: ObjectNode | null = await api.getObject(cursor).then((detail): ObjectNode | null => detail.object ?? null).catch(() => null);
          if (!current) break;
          chain.unshift(current);
          cursor = current.parent_id;
        }
        setLocateID(id);
        setLocateAncestors(chain);
      })();
    };
    window.addEventListener("tonkago:tree-locate-object", onLocate);
    // A request made while this tree was not mounted (other section
    // open) waits in tree/locate and is handled now.
    const waiting = takePendingLocate("object");
    if (waiting !== null) onLocate(new CustomEvent("tonkago:tree-locate-object", { detail: { id: waiting } }));
    return () => window.removeEventListener("tonkago:tree-locate-object", onLocate);
  }, []);
  const clearLocate = useCallback(() => {
    setLocateID(null);
    setLocateAncestors(null);
  }, []);

  const load = useCallback(() => {
    void api.listRoots().then(setRoots);
  }, []);

  useEffect(load, [load]);
  useTreeRefresh(load);

  // Classes for the "Objekt anlegen" submenu.
  useEffect(() => {
    void api.listClasses().then(setClasses).catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    if (query.trim() === "") {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void api
        .search(query.trim())
        .then(setResults)
        .catch(() => setResults(null));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="tree">
      {results ? (
        <>
          <h2>{t("tree.objects_title")}</h2>
          <ul>
            {pagedHits.visible.map((object) => (
              <li key={object.id}>
                <button
                  type="button"
                  className="tree-label"
                  onClick={() => openTab({ kind: "object", title: object.path, ref: object.id })}
                >
                  <Icon name={object.type === "folder" ? "folder" : "description"} /> {object.path}
                  {object.published && <span className="tree-published">●</span>}
                </button>
              </li>
            ))}
            {results.objects.length === 0 && <li className="tree-empty">{t("tree.no_hits")}</li>}
          </ul>
          <TreePager page={pagedHits.page} pages={pagedHits.pages} onPage={pagedHits.setPage} />
        </>
      ) : (
        <SidebarSection title={t("tree.objects_section")} dirty={objectsDirty}>
          <ul>
            <ObjectMainNode classes={classes} onReload={load} />
            {roots.map((node) => (
              <TreeNode
                key={node.id}
                node={node}
                classes={classes}
                onReload={load}
                locateID={locateID}
                locateAncestors={locateAncestors}
                onLocateHandled={clearLocate}
              />
            ))}
            {roots.length === 0 && <li className="tree-empty">{t("tree.empty")}</li>}
          </ul>
        </SidebarSection>
      )}
      {createAt !== null && (
        <CreateObjectModal parentID={createAt === "root" ? null : createAt} onClose={() => setCreateAt(null)} />
      )}
    </div>
  );
}

// ObjectMainNode is the virtual top node (ID 0) of the object tree: it
// is not movable, accepts drops as "move to root level", offers the
// grouped "Objekt anlegen" menu via right-click and opens the object
// grid on click.
function ObjectMainNode({ classes, onReload }: { classes: Class[]; onReload: () => void }) {
  const t = useT();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [createClassId, setCreateClassId] = useState<number | null>(null);
  const [createFolder, setCreateFolder] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const clipboard = useClipboardEntry("object");

  // classMenuItems mirrors the grouped submenu of the tree nodes.
  const classMenuItems = (): MenuItem[] => {
    const rows: MenuItem[] = [];
    rows.push({
      label: t("objects.type_folder"),
      icon: "folder",
      action: () => setCreateFolder(true),
    });
    rows.push({ label: "", separator: true });
    for (const group of groupClasses(classes)) {
      const entries: MenuItem[] = group.classes.map((classRow) => ({
        label: classRow.name,
        action: () => setCreateClassId(classRow.id),
      }));
      if (group.name) {
        rows.push({ label: group.name, icon: "folder_open", children: entries });
      } else {
        rows.push(...entries);
      }
    }
    if (rows.length <= 2) {
      rows.push({ label: t("tree.no_classes"), heading: true });
    }
    return rows;
  };

  const moveToRoot = async (sourceID: number) => {
    try {
      await api.moveObject(csrfToken ?? "", sourceID, null);
      notifyTreeChanged();
      onReload();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.move_failed") });
    }
  };

  return (
    <li
      className="tree-main-node"
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragOver(false);
        const sourceID = Number(event.dataTransfer.getData("text/tonkago-object"));
        if (sourceID) {
          void moveToRoot(sourceID);
        }
      }}
    >
      <div className={`tree-row ${dragOver ? "tree-drag-over" : ""}`}>
        <button
          type="button"
          draggable={false}
          className="tree-label tree-main-label"
          onClick={() => openTab({ kind: "object-grid", title: t("tree.objects_title"), ref: 0 })}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <Icon name="category" /> <span className="tree-node-name">{t("tree.objects_title")}</span>
        </button>
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { label: t("tree.create_object"), icon: "add", children: classMenuItems() },
            { label: "", separator: true },
            {
              label: t("tree.paste"),
              icon: "content_paste",
              disabled: clipboard == null,
              action: () => void pasteFromClipboard(csrfToken ?? "", "object", null),
            },
            { label: "", separator: true },
            { label: t("tree.open_object_grid"), icon: "grid_view", action: () => openTab({ kind: "object-grid", title: t("tree.objects_title"), ref: 0 }) },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
      {createClassId !== null && (
        <CreateObjectModal parentID={null} parentPath="/" initialClassId={createClassId} onClose={() => setCreateClassId(null)} />
      )}
      {createFolder && (
        <CreateObjectModal parentID={null} parentPath="/" folder onClose={() => setCreateFolder(false)} />
      )}
    </li>
  );
}
