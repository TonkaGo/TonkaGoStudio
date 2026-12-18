// Document tree in the content sidebar: pages/snippets with lazy
// children, drag & drop moving, right-click context menu (Anlegen:
// Seite/Snippet/Link/Ordner, rename, lock, delete, Zur Startseite
// umwandeln) and refresh on tree changes.
import { t, useT } from "../i18n";
import { openDocumentPage } from "../documentPath";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthStore } from "../auth/authStore";
import {
  convertDocument,
  createDocument,
  deleteDocument,
  getDocument,
  unpublishDocument,
  listDocumentChildren,
  listRootDocuments,
  listSites,
  lockDocument,
  moveDocument,
  reorderDocuments,
  renameDocument,
  saveDocumentSite,
  removeDocumentHome,
  type Document,
  type DocumentSite,
} from "../../api/documents";
import { ApiError } from "../../api/client";
import { listLanguages, type Language } from "../../api/languages";
import { SidebarSection, TreeContextMenu, notifyTreeChanged, useTreeRefresh, useSectionDirty, type MenuItem } from "./SidebarSection";
import { cutToClipboard, copyToClipboard, pasteFromClipboard } from "./clipboardActions";
import { useClipboardEntry } from "./clipboardStore";
import { useSidebarSearch } from "./sidebarSearch";
import { TreeChildSearch, TreePager, usePagedList, useTreePageSize } from "./treePager";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useSdkStore } from "../sdk/sdkStore";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../shared/messages";
import { uiAlert, uiConfirm, uiPrompt } from "../ui/dialogs";
import { useToastStore } from "../ui/toastStore";
import { Icon } from "../ui/Icon";
import { ElementSelector } from "../ui/ElementSelector";
import { Modal } from "../ui/Modal";
import { StudioSelect } from "../ui/StudioSelect";
import { LanguagePicker } from "../ui/LanguagePicker";
import { takePendingLocate } from "./locate";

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

// Drop position of a document drag on one row: the top band inserts
// before the target, the bottom band after it, the middle band moves
// the source into the target (not for links — they hold no children).
type DropPos = "before" | "after" | "into";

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
  const [dropPos, setDropPos] = useState<DropPos | null>(null);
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
  const locateRef = useRef<HTMLLIElement | null>(null);
  const locatePath = useMemo<Document[]>(() => {
    if (locateID == null || locateID === document.id || !locateAncestors) {
      return [];
    }
    const index = locateAncestors.findIndex((entry) => entry.id === document.id);
    return index >= 0 ? locateAncestors.slice(index + 1) : [];
  }, [locateID, locateAncestors, document.id]);
  const locateChildID = locatePath[0]?.id ?? null;
  useEffect(() => {
    if (locateChildID == null) {
      return;
    }
    let cancelled = false;
    void (async () => {
      if (children === null) {
        const loaded = await listDocumentChildren(document.id);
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
  }, [locateChildID, document.id]);
  useEffect(() => {
    if (!isLocateTarget) return;
    locateRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    onLocateHandled?.();
  }, [isLocateTarget, onLocateHandled]);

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
    if (!(await uiConfirm(message, { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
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
      disabled: !document.published,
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

  // onRowDragOver tracks the drop band (before/after/into) of a
  // document drag for the visual feedback and the drop action.
  const onRowDragOver = (event: React.DragEvent<HTMLLIElement>) => {
    if (!event.dataTransfer.types.includes("text/tonkago-document")) {
      return;
    }
    event.preventDefault();
    // The deepest hovered row wins: nested rows must not also update
    // their parent's band.
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1);
    if (document.type === "link") {
      setDropPos(ratio < 0.5 ? "before" : "after");
    } else if (ratio < 0.35) {
      setDropPos("before");
    } else if (ratio > 0.65) {
      setDropPos("after");
    } else {
      setDropPos("into");
    }
  };

  return (
    <li
      ref={locateRef}
      className={`${dropPos ? `tree-drop-${dropPos}` : ""}${isLocateTarget ? " tree-locate-target" : ""}`}
      onDragOver={onRowDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          setDropPos(null);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        // One action per drop: nested rows must not bubble up to the
        // parent row (that caused double moves and conflicts).
        event.stopPropagation();
        const position = dropPos;
        setDropPos(null);
        const sourceID = Number(event.dataTransfer.getData("text/tonkago-document"));
        if (!sourceID) {
          return;
        }
        if (position === "before" || position === "after") {
          void reorderAround(sourceID, position);
        } else {
          void moveInto(sourceID);
        }
      }}
    >
      <div className={`tree-row ${dropPos === "into" ? "tree-drag-over" : ""}`}>
        {document.type !== "link" && (document.child_count ?? 0) > 0 ? (
          <button type="button" className="tree-toggle" onClick={toggle} aria-expanded={expanded} aria-label={`${document.key} ${expanded ? t("tree.collapse") : t("tree.expand")}`}>
            <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
          </button>
        ) : <span className="tree-toggle" aria-hidden="true" />}
        <button
          type="button"
          draggable={!document.locked}
          onDragStart={(event) => {
            event.dataTransfer.setData("text/tonkago-document", String(document.id));
            event.dataTransfer.effectAllowed = "copyMove";
          }}
          className={`tree-label ${document.locked ? "tree-locked" : ""}`}
          title={document.path || document.key}
          onClick={() => openTab({ kind: "document", title: document.path, ref: document.id })}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <Icon name={docIcon(document.type, homeIDs.has(document.id))} /> <span className="tree-node-name">{document.key}</span>
          {document.published && <span className="tree-published">●</span>}
          {document.locked && <span className="tree-lock-icon" title={t("tree.locked")}><Icon name="lock" /></span>}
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
          <TreePager page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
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

export function siteDomainList(mainDomain: string, additionalDomains: string): string[] {
  const main = mainDomain.trim();
  const additional = additionalDomains.split("\n").map((domain) => domain.trim()).filter(Boolean);
  if (!main && additional.length > 0) {
    throw new Error(t("tree.main_domain_required"));
  }
  return main ? [main, ...additional] : [];
}

function ErrorDocumentInput({ label, value, onChange, onPending }: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  onPending: (pending: boolean) => void;
}) {
  const t = useT();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    let active = true;
    setPath("");
    setError(null);
    if (value !== null) {
      void getDocument(value)
        .then((page) => {
          if (active) setPath(page.path);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : t("tree.errordoc_load_failed"));
        });
    }
    return () => { active = false; };
  }, [value]);

  const choose = async (id: number) => {
    if (!Number.isSafeInteger(id) || id < 1) {
      setError(t("tree.invalid_document_id"));
      return;
    }
    const request = ++sequence.current;
    onPending(true);
    setError(null);
    try {
      const page = await getDocument(id);
      if (page.type !== "document") throw new Error(t("tree.errordoc_must_be_page"));
      if (request === sequence.current) onChange(page.id);
    } catch (err) {
      if (request === sequence.current) {
        setError(err instanceof Error ? err.message : t("tree.errordoc_pick_failed"));
      }
    } finally {
      if (request === sequence.current) onPending(false);
    }
  };

  return (
    <div className="field">
      <span>{label}</span>
      <div
        className="site-error-document"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("text/tonkago-document")) {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!event.dataTransfer.types.includes("text/tonkago-document")) {
            setError(t("tree.drop_page_hint"));
            return;
          }
          void choose(Number(event.dataTransfer.getData("text/tonkago-document")));
        }}
      >
        <span className="site-error-document-path">{value === null ? t("tree.drop_page_here") : path || `#${value}`}</span>
        {value !== null && (
          <button type="button" aria-label={t("tree.errordoc_remove", { label: label })} onClick={() => {
            sequence.current += 1;
            onPending(false);
            onChange(null);
          }}><Icon name="close" aria-hidden /></button>
        )}
        <button type="button" aria-label={t("tree.errordoc_select", { label: label })} onClick={() => setSelectorOpen(true)}>
          <Icon name="folder_open" />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <ElementSelector open={selectorOpen} kinds={["document"]} title={label} onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => { void choose(id); }} />
    </div>
  );
}

function SiteRootModal({ document, onClose }: { document: Document; onClose: () => void }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [site, setSite] = useState<DocumentSite | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mainDomain, setMainDomain] = useState("");
  const [additionalDomains, setAdditionalDomains] = useState("");
  const [languages, setLanguages] = useState<{ code: string; name: string }[]>([]);
  const [errorDocumentID, setErrorDocumentID] = useState<number | null>(null);
  const [errorDocuments, setErrorDocuments] = useState<Record<string, number>>({});
  const [mailFrom, setMailFrom] = useState("");
  const [redirectToMainDomain, setRedirectToMainDomain] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingInputs, setPendingInputs] = useState<Set<string>>(new Set());

  const setInputPending = (key: string, pending: boolean) => {
    setPendingInputs((current) => {
      const next = new Set(current);
      if (pending) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  useEffect(() => {
    void listSites()
      .then((rows) => {
        const existing = rows.find((row) => row.root_document_id === document.id);
        if (existing) {
          setSite(existing);
          setMainDomain(existing.domains[0] ?? "");
          setAdditionalDomains(existing.domains.slice(1).join("\n"));
          setErrorDocumentID(existing.error_document_id);
          setErrorDocuments(existing.error_documents ?? {});
          setMailFrom(existing.mail_from ?? "");
          setRedirectToMainDomain(existing.redirect_to_main_domain);
          setIsDefault(existing.is_default);
        }
        setLoaded(true);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t("tree.sites_load_failed")));
    void listLanguages()
      .then((loaded) => setLanguages(loaded.filter((language) => language.active)))
      .catch((err) => setError(err instanceof Error ? err.message : t("tree.languages_load_failed")));
  }, [document.id]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const domainList = siteDomainList(mainDomain, additionalDomains);
      await saveDocumentSite(csrfToken ?? "", site?.id ?? null, {
        root_document_id: document.id,
        domains: domainList,
        error_document_id: errorDocumentID,
        error_documents: errorDocuments,
        redirect_to_main_domain: redirectToMainDomain,
        is_default: isDefault,
        mail_from: mailFrom.trim(),
      });
      notifyTreeChanged();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(t("tree.domain_conflict"));
      } else {
        setError(messageOf(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={site ? t("tree.home_edit_title", { key: document.key }) : t("tree.convert_home_title", { key: document.key })}
      onClose={onClose} className="modal-form site-modal" backdropClassName="site-modal-backdrop" blockDragEvents footer={
        <>
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="primary" disabled={busy || !loaded || pendingInputs.size > 0} onClick={() => void save()}>
            {site ? t("common.save") : t("tree.set_home")}
          </button>
        </>
      }>
        <label className="field">
          <span>{t("tree.main_domain")}</span>
          <input value={mainDomain} onChange={(event) => setMainDomain(event.target.value)} placeholder="example.com" />
        </label>
        <label className="field">
          <span>{t("tree.additional_domains")}</span>
          <textarea
            rows={3}
            value={additionalDomains}
            onChange={(event) => setAdditionalDomains(event.target.value)}
            placeholder="www.example.com"
          />
        </label>
        <label className="field checkbox-line">
          <span>{t("tree.use_default_home")}</span>
          <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        </label>
        <p>{t("tree.default_home_hint")}</p>
        <label className="field checkbox-line">
          <span>{t("tree.redirect_domains")}</span>
          <input
            type="checkbox"
            checked={redirectToMainDomain}
            onChange={(event) => setRedirectToMainDomain(event.target.checked)}
          />
        </label>
        <label className="field">
          <span>{t("settings.mail_from")}</span>
          <input value={mailFrom} placeholder={site?.effective_mail_from || "info@example.test"} onChange={(event) => setMailFrom(event.target.value)} />
        </label>
        <p>{t("settings.mail_from_hint")}</p>
        <fieldset className="field">
          <legend>{t("tree.errordocuments")}</legend>
          <ErrorDocumentInput label={t("tree.default_errordoc")} value={errorDocumentID} onChange={setErrorDocumentID}
            onPending={(pending) => setInputPending("default", pending)} />
            {languages.map((language) => (
              <ErrorDocumentInput key={language.code} label={t("tree.language_errordoc", { name: language.name, code: language.code })}
                value={errorDocuments[language.code] ?? null}
                onPending={(pending) => setInputPending(language.code, pending)}
                onChange={(value) => {
                  setErrorDocuments((current) => {
                    const next = { ...current };
                    if (value !== null) {
                      next[language.code] = value;
                    } else {
                      delete next[language.code];
                    }
                    return next;
                  });
                }} />
            ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

// CreateDocumentModal is the "Anlegen" flow of the document tree: the
// type comes from the context-menu entry (editor-style). The dialog
// asks for the key (required), the title and the navigation name; it
// can also seed the SEO title (feeds the template .Doc.Title and the
// settings sidebar). For root nodes it also asks for the site.
function CreateDocumentModal({ parentID, parentPath, parentLanguage, siteID, initialKind, onClose }: { parentID: number | null; parentPath?: string; parentLanguage?: string; siteID: number; initialKind: string | null; onClose: () => void }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [sites, setSites] = useState<{ id: number; name: string; key: string; default_language?: string }[]>([]);
  const [selectedSite, setSelectedSite] = useState(siteID || 1);
  const kind = initialKind ?? "document";
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [navName, setNavName] = useState("");
  const [language, setLanguage] = useState(parentLanguage ?? "");
  const [languages, setLanguages] = useState<Language[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void listLanguages()
      .then((loaded) => setLanguages(loaded.filter((entry) => entry.active)))
      .catch(() => setLanguages([]));
    if (parentID === null) {
      void listSites()
        .then((rows) => {
          setSites(rows);
          if (rows.length > 0 && rows.some((row) => row.id === siteID)) {
            setSelectedSite(siteID);
          } else if (rows.length > 0) {
            setSelectedSite(rows[0].id);
          }
        })
        .catch(() => setSites([]));
    }
  }, [parentID, siteID]);

  // Default the language: parent page first, then the selected
  // site's default (root creation); the server inherits the same
  // way when nothing is chosen.
  useEffect(() => {
    if (language) return;
    if (parentLanguage) {
      setLanguage(parentLanguage);
      return;
    }
    const site = sites.find((row) => row.id === selectedSite);
    if (site?.default_language) setLanguage(site.default_language);
  }, [language, parentLanguage, selectedSite, sites]);

  const labels: Record<string, string> = {
    page: t("tree.kind_page"),
    document: t("tree.kind_page"),
    snippet: t("tree.kind_snippet"),
    link: t("tree.kind_link"),
    folder: t("tree.kind_folder"),
    email: t("tree.kind_email"),
  };

  const create = async () => {
    if (!key.trim()) {
      setError(t("tree.name_required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Title/navigation ride along in the create call so the page
      // is complete in one step (no follow-up settings write).
      const created = await createDocument(csrfToken ?? "", {
        site_id: parentID === null ? selectedSite : siteID,
        parent_id: parentID,
        key: key.trim(),
        type: kind,
        language,
        seo_title: title.trim(),
        nav_name: navName.trim() || title.trim(),
      });
      notifyTreeChanged();
      openTab({ kind: "document", title: created.path || created.key, ref: created.id });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("tree.create_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("tree.create_title", { kind: labels[kind] })} onClose={onClose} className="modal-form" footer={
      <>
        <button type="button" onClick={onClose}>{t("common.cancel")}</button>
        <button type="button" className="primary" disabled={busy || !key.trim()} onClick={() => void create()}>
          {t("tree.create_and_open")}
        </button>
      </>
    }>
        {parentID === null && sites.length > 0 && (
          <label className="field">
            <span>Site</span>
            <StudioSelect
              value={String(selectedSite)}
              options={sites.map((site) => ({ value: String(site.id), label: `${site.name} (${site.key})` }))}
              onChange={(value) => setSelectedSite(Number(value))}
            />
          </label>
        )}
        <label className="field">
          <span>{t("languages.pick_language")}</span>
          <LanguagePicker
            value={language}
            onChange={setLanguage}
            languages={languages}
            presets={[]}
            ariaLabel={t("languages.pick_language")}
          />
        </label>
        <label className="field">
          <span>{t("tree.name_key")} *</span>
          <input
            autoFocus
            data-modal-autofocus
            required
            value={key}
            onChange={(event) => setKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
            placeholder={t("tree.key_example")}
          />
        </label>
        <label className="field">
          <span>{t("documents.seo_title")}</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
          />
        </label>
        <label className="field">
          <span>{t("documents.nav_name")}</span>
          <input
            value={navName}
            onChange={(event) => setNavName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
          />
        </label>
        {parentPath && key.trim() && (
          <p className="hint">{parentPath.endsWith("/") ? `${parentPath}${key.trim()}` : `${parentPath}/${key.trim()}`}</p>
        )}
        {error && <p role="alert">{error}</p>}
    </Modal>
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
  onReload,
  homeIDs,
  homeSites,
  locateID,
  locateAncestors,
  onLocateHandled,
}: {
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
  const [dragOver, setDragOver] = useState(false);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const clipboard = useClipboardEntry("document");
  const [sites, setSites] = useState<DocumentSite[]>([]);
  // Lock state of the effective default home, refreshed when the
  // context menu opens so its entries read lock/unlock like DocNode's.
  const [homeLocked, setHomeLocked] = useState(false);
  // The effective default home document itself (for the site modal:
  // domains, 404 pages, default flag — same dialog as on the home
  // document's own node under Erweitert).
  const [homeDoc, setHomeDoc] = useState<Document | null>(null);
  const [siteModal, setSiteModal] = useState(false);
  // The main node IS the effective default home (fixed root of the
  // tree): its children render expanded underneath it like a
  // DocNode's, instead of the home document appearing again as a
  // separate node in the root list below.
  const homeID = sites.find((row) => row.is_effective_default)?.root_document_id ?? null;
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
  useEffect(() => {
    if (locateID != null && children?.some((child) => child.id === locateID)) {
      setExpanded(true);
      setChildQuery("");
    }
  }, [locateID, children]);

  const loadSites = useCallback(() => {
    void listSites().then(setSites).catch(() => setSites([]));
  }, []);
  useEffect(loadSites, [loadSites]);
  useTreeRefresh(loadSites);

  const openHome = () => {
    const site = sites.find((row) => row.is_effective_default);
    if (site?.root_document_id) {
      openTab({ kind: "document", title: t("tree.home"), ref: site.root_document_id });
    }
  };

  const toggleLock = async (subtree: boolean) => {
    const site = sites.find((row) => row.is_effective_default);
    if (!site?.root_document_id) return;
    
    try {
      // Get the current document to check its lock status
      const doc = await getDocument(site.root_document_id);
      await lockDocument(csrfToken ?? "", site.root_document_id, !doc.locked, subtree);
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
        const sourceID = Number(event.dataTransfer.getData("text/tonkago-document"));
        if (sourceID) {
          void moveToRoot(sourceID);
        }
      }}
    >
      <div className={`tree-row ${dragOver ? "tree-drag-over" : ""}`}>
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
          draggable={Boolean(sites.find((row) => row.is_effective_default)?.root_document_id)}
          onDragStart={(event) => {
            const homeID = sites.find((row) => row.is_effective_default)?.root_document_id;
            if (!homeID) return;
            event.dataTransfer.setData("text/tonkago-document", String(homeID));
            event.dataTransfer.effectAllowed = "copyMove";
          }}
          className={`tree-label tree-main-label${homeLocked ? " tree-locked" : ""}`}
          onClick={openHome}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
            const homeID = sites.find((row) => row.is_effective_default)?.root_document_id;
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
          <TreePager page={pagedChildren.page} pages={pagedChildren.pages} onPage={pagedChildren.setPage} />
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

export function DocumentTree() {
  const t = useT();
  const openTab = useOpenTab();
  const query = useSidebarSearch((state) => state.query);
  const pageSize = useTreePageSize();
  const [roots, setRoots] = useState<Document[]>([]);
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
    // The effective default site's home IS the MainNode (fixed root
    // of the tree, expandable with its children), so exactly that
    // one document is filtered out of the root list to avoid showing
    // it twice. Every other home page (other sites' roots) stays a
    // regular tree node with home icon and edit/remove-home in its
    // context menu — filtering those out would make them and their
    // subtrees unreachable, because MainNode only represents the
    // effective default. allSettled keeps a failing /documents/sites
    // from blanking the tree (roots then stay unfiltered).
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
        const effectiveRootID = sites?.find((site) => site.is_effective_default)?.root_document_id ?? null;
        setRoots(effectiveRootID == null ? docs : docs.filter((doc) => doc.id !== effectiveRootID));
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
    const timer = window.setTimeout(() => {
      void quickSearch(query.trim(), 50)
        .then((hits) => setResults(hits.filter((hit) => hit.kind === "document")))
        .catch(() => setResults(null));
    }, 250);
    return () => window.clearTimeout(timer);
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
          <TreePager page={pagedHits.page} pages={pagedHits.pages} onPage={pagedHits.setPage} />
        </>
      ) : (
        <SidebarSection title={t("tree.pages_section")} dirty={pagesDirty}>
          <ul>
            <MainNode onReload={load} homeIDs={homeIDs} homeSites={homeSites} locateID={locateID} locateAncestors={locateAncestors} onLocateHandled={clearLocate} />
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
            {/* The MainNode carries the effective default site's home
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
