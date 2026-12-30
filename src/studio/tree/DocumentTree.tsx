// Document tree in the content sidebar: pages/snippets with lazy
// children, drag & drop moving, right-click context menu (Anlegen:
// Seite/Snippet/Link/Ordner, rename, lock, delete, Zur Startseite
// umwandeln) and refresh on tree changes.
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  convertDocument,
  deleteDocument,
  getDocument,
  listDocumentChildren,
  listRootDocuments,
  listSites,
  lockDocument,
  moveDocument,
  removeDocumentHome,
  renameDocument,
  reorderDocuments,
  unpublishDocument,
  type Document,
  type DocumentSite,
} from "../../api/documents";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useAuthStore } from "../auth/authStore";
import { openDocumentPage } from "../documentPath";
import { useT } from "../i18n";
import { useSdkStore } from "../sdk/sdkStore";
import { messageOf } from "../shared/messages";
import { Icon } from "../ui/Icon";
import { StudioPager } from "../ui/StudioPager";
import { uiAlert, uiConfirm, uiConfirmDelete, uiPrompt } from "../ui/dialogs";
import { useToastStore } from "../ui/toastStore";
import { useOpenTab } from "../workspace/tabRoutes";
import { CreateDocumentModal } from "./CreateDocumentModal";
import {
  SidebarSection,
  TreeContextMenu,
  notifyTreeChanged,
  useSectionDirty,
  useTreeRefresh,
  type MenuItem,
} from "./SidebarSection";
import { SiteRootModal } from "./SiteRootModal";
import { TreeRowMore } from "./TreeRowMore";
import { copyToClipboard, cutToClipboard, pasteFromClipboard } from "./clipboardActions";
import { useClipboardEntry } from "./clipboardStore";
import { takePendingLocate } from "./locate";
import { useSidebarSearch } from "./sidebarSearch";
import { beginTreeDrag, endTreeDrag, treeDrop } from "./treeDrop";
import { TreeChildSearch, usePagedList, useTreePageSize } from "./treePager";
import { useLocateBranch, useLocateTarget } from "./useTreeLocate";

interface DocNodeProps {
  document: Document;
  homeIDs: Set<number>;
  // Sites that own a home document, keyed by root document id.
  homeSites: Map<number, { id: number; isDefault: boolean; isEffectiveDefault: boolean }>;
  onReload: () => void;
  locateID?: number | null;
  locateAncestors?: Document[] | null;
  onLocateHandled?: () => void;
}

// docIcon maps the document type to its Material icon name; home pages
// (site roots) carry the home icon so they are recognizable in the tree.
function docIcon(type: string, home: boolean): string {
  if (home) {
    return "home";
  }
  switch (type) {
    case "folder":
      return "folder";
    case "snippet":
      return "extension";
    case "link":
      return "link";
    case "email":
      return "mail";
    default:
      return "description";
  }
}

function DocNode({ document, homeIDs, homeSites, onReload, locateID, locateAncestors, onLocateHandled }: DocNodeProps) {
  const t = useT();
  // Site that owns this document as its home (root), if any; the
  // topmost home (path "/" of the effective default site) cannot
  // lose its home status.
  const homeSite = homeSites.get(document.id) ?? null;
  const [children, setChildren] = useState<Document[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [siteModal, setSiteModal] = useState(false);
  const [createKind, setCreateKind] = useState<string | null>(null);
  const pageSize = useTreePageSize();
  const [childQuery, setChildQuery] = useState("");
  const pagedChildren = usePagedList(children ?? [], childQuery, pageSize, (item) => item.key);
  const openTab = useOpenTab();
  const moduleMenus = useSdkStore((state) => state.menus);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const clipboard = useClipboardEntry("document");

  const toggle = () => {
    if (!expanded && children === null) {
      void listDocumentChildren(document.id).then(setChildren);
    }
    setExpanded(!expanded);
  };

 // Locate (editor-style): when the header asks for a document,
  // expand only the ancestors on its path (computed by the tree root
  // from the parent chain), clear the child filter and jump the
  // pager to the page holding the next level. The target node itself
  // highlights and scrolls into view.
  const isLocateTarget = locateID != null && locateID === document.id;
  const locateRef = useLocateTarget(isLocateTarget, locateAncestors, onLocateHandled);
  const locatePath = useMemo<Document[]>(() => {
    if (locateID == null || locateID === document.id || !locateAncestors) {
      return [];
    }
    const index = locateAncestors.findIndex((entry) => entry.id === document.id);
    return index >= 0 ? locateAncestors.slice(index + 1) : [];
  }, [locateID, locateAncestors, document.id]);
  useLocateBranch(locatePath[0]?.id, children, pageSize, childQuery, setExpanded, setChildQuery, pagedChildren.setPage);

  const reload = useCallback(() => {
    if (expanded) {
      void listDocumentChildren(document.id).then(setChildren);
    }
    onReload();
  }, [expanded, document.id, onReload]);

  useEffect(reload, [reload]);

  // Tree changes (create/move/publish) refresh the open children too,
  // not only the root list the DocumentTree reloads.
  useTreeRefresh(() => {
    if (expanded) {
      void listDocumentChildren(document.id).then(setChildren);
    }
  });

  // removeHome turns a home page back into a normal page by
  // clearing the site's root document. The topmost home (path "/"
  // of the effective default site) is protected.
  const removeHome = async () => {
    if (!homeSite) {
      return;
    }
    if (document.path === "/" && homeSite.isEffectiveDefault) {
      void uiAlert(t("tree.top_home_protected"), { title: t("tree.remove_home") });
      return;
    }
    if (!(await uiConfirm(t("tree.remove_home_confirm", { path: document.path }), { title: t("tree.remove_home"), danger: true }))) {
      return;
    }
    try {
      await removeDocumentHome(csrfToken ?? "", homeSite.id);
      useToastStore.getState().push(t("tree.home_removed", { path: document.path }), "success");
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.remove_home_failed") });
    }
  };

  const rename = async () => {
    const newKey = await uiPrompt(t("tree.rename_prompt"), document.key, { title: t("common.rename") });
    if (!newKey || newKey === document.key) {
      return;
    }
    try {
      await renameDocument(csrfToken ?? "", document.id, newKey);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.rename_failed"), { title: t("tree.rename_failed") });
    }
  };

  const toggleLock = async (subtree: boolean) => {
    try {
      await lockDocument(csrfToken ?? "", document.id, !document.locked, subtree);
      notifyTreeChanged();
      // Reload the tree to update the local state
      onReload();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.lock_failed") });
    }
  };

  const remove = async () => {
    const childCount = document.child_count ?? 0;
    const message =
      childCount > 0
        ? t("tree.delete_confirm_with_children", { path: document.path }) +
          "\n" +
          (childCount === 1 ? t("tree.delete_children_one") : t("tree.delete_children_many", { count: childCount }))
        : t("tree.delete_confirm", { path: document.path });
    if (!(await uiConfirmDelete(message))) {
      return;
    }
    try {
      await deleteDocument(csrfToken ?? "", document.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.delete_failed"), { title: t("tree.delete_failed") });
    }
  };

  const unpublishDocumentNow = async () => {
    try {
      await unpublishDocument(csrfToken ?? "", document.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.unpublish_failed") });
    }
  };

  const convertNow = async (kind: string) => {
    try {
      await convertDocument(csrfToken ?? "", document.id, kind);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.convert_failed") });
    }
  };

  // moveTo sends the move call for one document below a new parent.
  const moveTo = async (sourceID: number, parentID: number | null) => {
    await moveDocument(csrfToken ?? "", sourceID, parentID);
  };

  const moveInto = async (sourceID: number) => {
    try {
      await moveTo(sourceID, document.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.move_failed"), { title: t("tree.move_failed") });
    }
  };

  // reorderAround drops a dragged document before or after this node:
  // cross-parent moves run first, then the full sibling order of the
  // target parent is written in one call.
  const reorderAround = async (sourceID: number, position: "before" | "after") => {
    if (sourceID === document.id) {
      return;
    }
    try {
      const parentId = document.parent_id ?? null;
      const listSiblings = () => (parentId === null ? listRootDocuments() : listDocumentChildren(parentId));
      let siblings = await listSiblings();
      if (!siblings.some((sibling) => sibling.id === sourceID)) {
        await moveTo(sourceID, parentId);
        siblings = await listSiblings();
      }
      const order = siblings.map((sibling) => sibling.id).filter((id) => id !== sourceID);
      let index = order.indexOf(document.id);
      if (index === -1) {
        return;
      }
      if (position === "after") {
        index += 1;
      }
      order.splice(index, 0, sourceID);
      await reorderDocuments(csrfToken ?? "", parentId, order);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : t("tree.reorder_failed"), { title: t("tree.reorder_failed") });
    }
  };

 // editor-style context menu: create entries on top, clipboard
  // and lifecycle actions, then "Erweitert" (Convert to, Lock,
  // Use as site/home) and Aktualisieren at the bottom. Every
 // action is the same one as before, just grouped like the editor.
  const items: MenuItem[] = [];
  if (document.type !== "link") {
    items.push(
      { label: t("tree.new_folder"), icon: "create_new_folder", action: () => setCreateKind("folder") },
      {
        label: t("tree.new_page"),
        icon: "description",
        children: [
          { label: t("tree.kind_page"), icon: "description", action: () => setCreateKind("document") },
          { label: t("tree.kind_snippet"), icon: "content_copy", action: () => setCreateKind("snippet") },
          { label: t("tree.kind_email"), icon: "mail", action: () => setCreateKind("email") },
        ],
      },
      { label: t("tree.new_link"), icon: "link", action: () => setCreateKind("link") },
      { label: t("tree.new_hardlink"), icon: "link", action: () => setCreateKind("link") },
    );
  }
  const canPasteHere = clipboard != null && document.type !== "link";
  const convertTargets = (["snippet", "email", "link", "document"] as const).filter(
    (kind) => kind !== document.type,
  );
  // Mirror of the core Convert guards (service/documents.go):
  // folders, site roots (no parent), locked and published
  // documents cannot be converted — the entry is hidden entirely
  // rather than shown disabled.
  const canConvert =
    document.type !== "folder" &&
    document.parent_id !== null &&
    !document.locked &&
    !document.published &&
    convertTargets.length > 0;
  items.push(
    { label: "", separator: true },
    { label: t("common.rename"), icon: "edit", action: () => void rename() },
    { label: t("tree.copy"), icon: "content_copy", action: () => copyToClipboard("document", document.id, document.key || document.path) },
    { label: t("tree.cut"), icon: "content_cut", action: () => cutToClipboard("document", document.id, document.key || document.path) },
    {
      label: t("tree.paste"),
      icon: "content_paste",
      disabled: !canPasteHere,
      action: () => void pasteFromClipboard(csrfToken ?? "", "document", document.id),
    },
    { label: "", separator: true },
    {
      label: t("tree.unpublish"),
      icon: "visibility_off",
      disabled: !document.published || document.type === "folder",
      action: () => void unpublishDocumentNow(),
    },
    {
      label: t("common.delete"),
      icon: "delete",
      action: () => void remove(),
      danger: true,
      // A site's home page cannot be deleted (the service refuses
      // it too); remove its home status first via Erweitert.
      disabled: homeSite != null,
    },
    {
      label: t("tree.open_new_window"),
      icon: "open_in_new",
      action: () => openDocumentPage(document.path),
    },
    { label: "", separator: true },
    {
      label: t("tree.advanced"),
      icon: "settings",
      children: [
        ...(canConvert
          ? [
              {
          label: t("tree.convert_to"),
          icon: "repeat",
          children: convertTargets.map((kind) => ({
            label: kind === "document" ? t("tree.kind_page") : kind === "snippet" ? t("tree.kind_snippet") : kind === "email" ? t("tree.kind_email") : t("tree.kind_link"),
            icon: docIcon(kind, false),
            action: () => void convertNow(kind),
          })),
              } as MenuItem,
            ]
          : []),
        {
          label: t("tree.lock"),
          icon: "lock",
          children: [
            {
              label: document.locked ? t("tree.unlock") : t("tree.lock"),
              icon: document.locked ? "lock_open" : "lock",
              action: () => void toggleLock(false),
            },
            {
              label: document.locked ? t("tree.unlock_subtree") : t("tree.lock_subtree"),
              icon: "lock",
              action: () => void toggleLock(true),
            },
          ],
        },
        ...(homeSite
          ? [
              { label: t("tree.edit_home"), icon: "home_work", action: () => setSiteModal(true) },
              {
                label: t("tree.remove_home"),
                icon: "home",
                action: () => void removeHome(),
                disabled: document.path === "/" && homeSite.isEffectiveDefault,
              },
            ]
          : [{ label: t("tree.convert_home"), icon: "home", action: () => setSiteModal(true) }]),
        {
          label: t("tree.show_links"),
          icon: "link",
          action: () =>
            openTab({ kind: "document", title: document.path, ref: document.id, panel: "abhaengigkeiten" }),
        },
      ],
    },
    {
      label: t("tree.refresh"),
      icon: "refresh",
      action: () => onReload(),
    },
  );
  // Native studio module menu items (bundle registrations via the SDK).
  for (const spec of moduleMenus) {
    if (spec.kind !== "document") {
      continue;
    }
    items.push({
      label: spec.label,
      action: () => spec.action({ id: document.id, key: document.key, path: document.path, type: document.type }),
    });
  }

  return (
    <li
      ref={locateRef}
      className={isLocateTarget ? "tree-locate-target" : undefined}
      {...treeDrop({
        kind: "document",
        mode: document.type === "link" ? "sibling" : "document",
        move: (id, side) => side === "into" ? moveInto(id) : reorderAround(id, side),
      })}
    >
      <div className="tree-row">
        {document.type !== "link" && (document.child_count ?? 0) > 0 ? (
          <button type="button" className="tree-toggle" onClick={toggle} aria-expanded={expanded} aria-label={`${document.key} ${expanded ? t("tree.collapse") : t("tree.expand")}`}>
            <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
          </button>
        ) : <span className="tree-toggle" aria-hidden="true" />}
        <button
          type="button"
          draggable={!document.locked}
          onDragStart={(event) => {
            beginTreeDrag(event, "document", document.id);
          }}
          onDragEnd={endTreeDrag}
          className={`tree-label ${document.locked ? "tree-locked" : ""}`}
          title={document.path || document.key}
          onClick={() => openTab({ kind: "document", title: document.path, ref: document.id })}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <Icon name={docIcon(document.type, homeIDs.has(document.id))} /> <span className="tree-node-name">{document.key}</span>
          {document.published && document.type !== "folder" && <span className="tree-published">●</span>}
          {document.locked && <span className="tree-lock-icon" title={t("tree.locked")}><Icon name="lock" /></span>}
        </button>
        <TreeRowMore onOpen={setMenu} />
      </div>
      {expanded && children !== null && (
        <>
          {(pagedChildren.pages > 1 || childQuery !== "") && (
            <TreeChildSearch name={document.key} value={childQuery} onChange={setChildQuery} />
          )}
          <ul>
            {pagedChildren.visible.map((child) => (
              <DocNode
                key={child.id}
                document={child}
                homeIDs={homeIDs}
                homeSites={homeSites}
                onReload={onReload}
                locateID={locateID}
                locateAncestors={locatePath}
                onLocateHandled={onLocateHandled}
              />
            ))}
          </ul>
          <StudioPager variant="tree" page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
        </>
      )}
      {menu && <TreeContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />}
      {siteModal && <SiteRootModal document={document} onClose={() => setSiteModal(false)} />}
      {createKind && (
        <CreateDocumentModal
          parentID={document.id}
          parentPath={document.path}
          parentLanguage={document.language}
          siteID={document.site_id}
          initialKind={createKind}
          onClose={() => setCreateKind(null)}
        />
      )}
    </li>
  );
}

// MainNode is the fixed top node of the document tree and at the
// same time the effective default site's home page: clicking opens
// it, the toggle expands its children (the root list filters exactly
// this one document out to avoid a duplicate node below). It is not
// movable, accepts drops as "move to root level", and its context
// menu offers Anlegen, paste, lock/unlock and editing the home site
// (domains, 404 pages). Other sites' home pages stay regular nodes.
function MainNode({
  homeID,
  onReload,
  homeIDs,
  homeSites,
  locateID,
  locateAncestors,
  onLocateHandled,
}: {
  // The top page of the tree (see topDocumentID).
  homeID: number | null;
  onReload: () => void;
  homeIDs: Set<number>;
  homeSites: Map<number, { id: number; isDefault: boolean; isEffectiveDefault: boolean }>;
  locateID?: number | null;
  locateAncestors?: Document[] | null;
  onLocateHandled?: () => void;
}) {
  const t = useT();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [createRoot, setCreateRoot] = useState<string | null>(null);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const clipboard = useClipboardEntry("document");
  // Lock state of the top page, refreshed when the
  // context menu opens so its entries read lock/unlock like DocNode's.
  const [homeLocked, setHomeLocked] = useState(false);
  // The top page itself (for the site modal:
  // domains, 404 pages, default flag — same dialog as on the home
  // document's own node under Erweitert).
  const [homeDoc, setHomeDoc] = useState<Document | null>(null);
  const [siteModal, setSiteModal] = useState(false);
  // The main node IS the top page (fixed root of the tree): its
  // children render expanded underneath it like a DocNode's, instead
  // of the page appearing again as a separate node in the list below.
  const [children, setChildren] = useState<Document[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const pageSize = useTreePageSize();
  const [childQuery, setChildQuery] = useState("");
  const pagedChildren = usePagedList(children ?? [], childQuery, pageSize, (item) => item.key);
  const loadChildren = useCallback(() => {
    if (homeID) {
      void listDocumentChildren(homeID).then(setChildren).catch(() => setChildren(null));
    }
  }, [homeID]);
  useEffect(loadChildren, [loadChildren]);
  useTreeRefresh(loadChildren);
  // Load the home's lock state (and the document for the site
  // modal) up front, so the lock icon in the label and the
  // edit-home entry are correct from the first render, not only
  // after the context menu was opened once.
  useEffect(() => {
    if (!homeID) {
      return;
    }
    let cancelled = false;
    void getDocument(homeID)
      .then((doc) => {
        if (!cancelled) {
          setHomeLocked(doc.locked);
          setHomeDoc(doc);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [homeID]);
  const homeIndex = locateAncestors?.findIndex(item => item.id === homeID) ?? -1;
  const nextID = homeIndex >= 0 ? locateAncestors?.[homeIndex + 1]?.id : undefined;
  useLocateBranch(nextID, children, pageSize, childQuery, setExpanded, setChildQuery, pagedChildren.setPage);
  const isHomeTarget = homeID != null && locateID === homeID;
  const homeRef = useLocateTarget(isHomeTarget, locateAncestors, onLocateHandled);

  const openHome = () => {
    if (homeID) {
      openTab({ kind: "document", title: t("tree.home"), ref: homeID });
    }
  };

  const toggleLock = async (subtree: boolean) => {
    if (!homeID) return;

    try {
      // Get the current document to check its lock status
      const doc = await getDocument(homeID);
      await lockDocument(csrfToken ?? "", homeID, !doc.locked, subtree);
      setHomeLocked(!doc.locked);
      notifyTreeChanged();
      onReload();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.lock_failed") });
    }
  };

  const moveToRoot = async (sourceID: number) => {
    try {
      await moveDocument(csrfToken ?? "", sourceID, null);
      notifyTreeChanged();
      onReload();
    } catch (err) {
      void uiAlert(messageOf(err), { title: t("tree.move_failed") });
    }
  };

  return (
    <li
      ref={homeRef}
      className={isHomeTarget ? "tree-main-node tree-locate-target" : "tree-main-node"}
      {...treeDrop({
        kind: "document",
        mode: "folder", move: moveToRoot,
      })}
    >
      <div className="tree-row">
        {(children?.length ?? 0) > 0 && (
          <button type="button" className="tree-toggle" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-label={`${t("tree.home")} ${expanded ? t("tree.collapse") : t("tree.expand")}`}>
            <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
          </button>
        )}
        <button
          type="button"
          // The virtual "Startseite" node itself must not be
          // movable in the tree, but it IS a valid reference
          // source: dragging it sets the home document id so it
          // can be dropped into property/reference fields (the
          // tree's own move handlers reject home documents).
          draggable={Boolean(homeID)}
          onDragStart={(event) => {
            if (!homeID) return;
            endTreeDrag();
            event.dataTransfer.setData("text/tonkago-document", String(homeID));
            event.dataTransfer.effectAllowed = "copy";
          }}
          onDragEnd={endTreeDrag}
          className={`tree-label tree-main-label${homeLocked ? " tree-locked" : ""}`}
          onClick={openHome}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
            if (homeID) {
              void getDocument(homeID)
                .then((doc) => {
                  setHomeLocked(doc.locked);
                  setHomeDoc(doc);
                })
                .catch(() => undefined);
            }
          }}
        >
          <Icon name="home" /> <span className="tree-node-name">{t("tree.home")}</span>
          {homeLocked && <span className="tree-lock-icon" title={t("tree.locked")}><Icon name="lock" /></span>}
        </button>
        <TreeRowMore onOpen={setMenu} />
      </div>
      {expanded && children !== null && (
        <>
          {(pagedChildren.pages > 1 || childQuery !== "") && (
            <TreeChildSearch name={t("tree.home")} value={childQuery} onChange={setChildQuery} />
          )}
          <ul>
            {pagedChildren.visible.map((child) => (
              <DocNode
                key={child.id}
                document={child}
                homeIDs={homeIDs}
                homeSites={homeSites}
                onReload={onReload}
                locateID={locateID ?? null}
                locateAncestors={locateAncestors ?? null}
                onLocateHandled={onLocateHandled}
              />
            ))}
          </ul>
          <StudioPager variant="tree" page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
        </>
      )}
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            {
              label: t("common.create"),
              children: (["document", "snippet", "link", "folder", "email"] as const).map((kind) => ({
                label: t(kind === "document" ? "tree.kind_page" : `tree.kind_${kind}`),
                icon: kind === "document" ? "description" : kind === "snippet" ? "content_copy" : kind === "link" ? "link" : kind === "email" ? "mail" : "create_new_folder",
                action: () => setCreateRoot(kind),
              })),
            },
            { label: "", separator: true },
            {
              label: t("tree.paste"),
              icon: "content_paste",
              disabled: clipboard == null,
              action: () => void pasteFromClipboard(csrfToken ?? "", "document", null),
            },
            { label: "", separator: true },
            {
              label: t("tree.lock"),
              icon: "lock",
              children: [
                {
                  label: homeLocked ? t("tree.unlock") : t("tree.lock"),
                  icon: homeLocked ? "lock_open" : "lock",
                  action: () => void toggleLock(false),
                },
                {
                  label: homeLocked ? t("tree.unlock_subtree") : t("tree.lock_subtree"),
                  icon: "lock",
                  action: () => void toggleLock(true),
                },
              ],
            },
            { label: "", separator: true },
            {
              label: t("tree.edit_home"),
              icon: "home_work",
              disabled: !homeDoc,
              action: () => setSiteModal(true),
            },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
      {siteModal && homeDoc && <SiteRootModal document={homeDoc} onClose={() => setSiteModal(false)} />}
      {createRoot && (
        <CreateDocumentModal parentID={homeID} parentPath="/" siteID={1} initialKind={createRoot} onClose={() => setCreateRoot(null)} />
      )}
    </li>
  );
}

// topDocumentID picks the page of the fixed first row: the page at "/".
// The default website does not decide this, because its home page can sit
// anywhere below and has its own row there.
export function topDocumentID(roots: Pick<Document, "id" | "path">[], sites: Pick<DocumentSite, "root_document_id" | "root_path" | "is_effective_default">[]): number | null {
  const top = roots.find((doc) => doc.path === "/")?.id ?? sites.find((site) => site.root_path === "/")?.root_document_id;
  if (top != null) return top;
  const home = sites.find((site) => site.is_effective_default)?.root_document_id;
  return roots.some((doc) => doc.id === home) ? home ?? null : null;
}

export function DocumentTree() {
  const t = useT();
  const openTab = useOpenTab();
  const query = useSidebarSearch((state) => state.query);
  const pageSize = useTreePageSize();
  const [roots, setRoots] = useState<Document[]>([]);
  const [topID, setTopID] = useState<number | null>(null);
  const [homeIDs, setHomeIDs] = useState<Set<number>>(new Set());
  const [homeSites, setHomeSites] = useState<Map<number, { id: number; isDefault: boolean; isEffectiveDefault: boolean }>>(new Map());
  const [results, setResults] = useState<QuickSearchHit[] | null>(null);
  const pagedHits = usePagedList(results ?? [], "", pageSize);
 // Locate request from the document header (editor-style): the
  // ancestor chain is resolved here once, then threaded down.
  const [locateID, setLocateID] = useState<number | null>(null);
  const [locateAncestors, setLocateAncestors] = useState<Document[] | null>(null);
  useEffect(() => {
    const onLocate = (event: Event) => {
      takePendingLocate("document");
      const id = Number((event as CustomEvent<{ id?: number }>).detail?.id);
      if (!Number.isInteger(id) || id <= 0) {
        return;
      }
      void (async () => {
        const chain: Document[] = [];
        let cursor = id;
        const seen = new Set<number>();
        while (cursor > 0 && !seen.has(cursor)) {
          seen.add(cursor);
          const current = await getDocument(cursor).catch(() => null);
          if (!current) break;
          chain.unshift(current);
          cursor = current.parent_id ?? 0;
        }
        setLocateID(id);
        setLocateAncestors(chain);
      })();
    };
    window.addEventListener("tonkago:tree-locate-document", onLocate);
    // A request made while this tree was not mounted (other section
    // open) waits in tree/locate and is handled now.
    const waiting = takePendingLocate("document");
    if (waiting !== null) onLocate(new CustomEvent("tonkago:tree-locate-document", { detail: { id: waiting } }));
    return () => window.removeEventListener("tonkago:tree-locate-document", onLocate);
  }, []);
  const clearLocate = useCallback(() => {
    setLocateID(null);
    setLocateAncestors(null);
  }, []);

  const load = useCallback(() => {
    // The top page IS the MainNode (fixed root of the tree, expandable
    // with its children), so exactly that one document is filtered out
    // of the root list to avoid showing it twice. Every other home page
    // stays a regular tree node with home icon and edit/remove-home in
    // its context menu. allSettled keeps a failing /documents/sites
    // from blanking the tree.
    void Promise.allSettled([listRootDocuments(), listSites()]).then(([docsResult, sitesResult]) => {
      const sites = sitesResult.status === "fulfilled" ? sitesResult.value : null;
      if (sites) {
        setHomeIDs(new Set(sites.flatMap((site) => site.root_document_id === null ? [] : [site.root_document_id])));
        setHomeSites(new Map(
          sites
            .filter((site) => site.root_document_id !== null)
            .map((site) => [site.root_document_id as number, { id: site.id, isDefault: site.is_default, isEffectiveDefault: site.is_effective_default }]),
        ));
      } else {
        setHomeIDs(new Set());
        setHomeSites(new Map());
      }
      if (docsResult.status === "fulfilled") {
        const docs = docsResult.value;
        const top = topDocumentID(docs, sites ?? []);
        setTopID(top);
        setRoots(docs.filter((doc) => doc.id !== top));
      } else {
        setRoots([]);
      }
    });
  }, []);

  useEffect(load, [load]);
  useTreeRefresh(load);

  // The shared sidebar search field lists flat document hits (quick
  // search over all documents the caller may view).
  useEffect(() => {
    if (query.trim() === "") {
      setResults(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void quickSearch(query.trim(), 50)
        .then((hits) => cancelled || setResults(hits.filter((hit) => hit.kind === "document")))
        .catch(() => { if (!cancelled) setResults(null); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query]);

  const pagesDirty = useSectionDirty(["document"]);

  return (
    <div className="tree">
      {results ? (
        <>
          <ul>
            {pagedHits.visible.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  className="tree-label"
                  onClick={() => openTab({ kind: "document", title: hit.path, ref: hit.id })}
                >
                  <Icon name="description" /> {hit.path}
                  {hit.published && <span className="tree-published">●</span>}
                </button>
              </li>
            ))}
            {results.length === 0 && <li className="tree-empty">{t("tree.no_hits")}</li>}
          </ul>
          <StudioPager variant="tree" page={pagedHits.page} pages={pagedHits.pages} onPage={pagedHits.setPage} />
        </>
      ) : (
        <SidebarSection title={t("tree.pages_section")} dirty={pagesDirty}>
          <ul>
            <MainNode homeID={topID} onReload={load} homeIDs={homeIDs} homeSites={homeSites} locateID={locateID} locateAncestors={locateAncestors} onLocateHandled={clearLocate} />
            {roots.map((document) => (
              <DocNode
                key={document.id}
                document={document}
                homeIDs={homeIDs}
                homeSites={homeSites}
                onReload={load}
                locateID={locateID}
                locateAncestors={locateAncestors}
                onLocateHandled={clearLocate}
              />
            ))}
            {/* The MainNode carries the top page
                with its children; the empty state only applies when
                there is no home node at all (no site configured). */}
            {roots.length === 0 && homeIDs.size === 0 && (
              <li className="tree-empty">{t("tree.no_pages")}</li>
            )}
          </ul>
        </SidebarSection>
      )}
    </div>
  );
}
