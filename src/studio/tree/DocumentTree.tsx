// Document tree in the content sidebar: pages/snippets with lazy
// children, drag & drop moving, right-click context menu (Anlegen:
// Seite/Snippet/Link/Ordner, rename, lock, delete, Zur Startseite
// umwandeln) and refresh on tree changes.
import { t, useT } from "../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuthStore } from "../auth/authStore";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocumentChildren,
  listRootDocuments,
  listSites,
  lockDocument,
  moveDocument,
  reorderDocuments,
  renameDocument,
  saveDocumentSite,
  type Document,
  type DocumentSite,
} from "../../api/documents";
import { ApiError } from "../../api/client";
import { listLanguages } from "../../api/languages";
import { SidebarSection, TreeContextMenu, notifyTreeChanged, useTreeRefresh, useSectionDirty, type MenuItem } from "./SidebarSection";
import { useSidebarSearch } from "./sidebarSearch";
import { TreeChildSearch, TreePager, usePagedList, useTreePageSize } from "./treePager";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useSdkStore } from "../sdk/sdkStore";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../shared/messages";
import { uiAlert, uiConfirm, uiPrompt } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { ElementSelector } from "../ui/ElementSelector";
import { Modal } from "../ui/Modal";

interface DocNodeProps {
  document: Document;
  homeIDs: Set<number>;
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

function DocNode({ document, homeIDs, onReload, locateID, locateAncestors, onLocateHandled }: DocNodeProps) {
  const t = useT();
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

  const toggle = () => {
    if (!expanded && children === null) {
      void listDocumentChildren(document.id).then(setChildren);
    }
    setExpanded(!expanded);
  };

  // Locate (ReferenceCMS-style): when the header asks for a document,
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

  const toggleLock = async () => {
    await lockDocument(csrfToken ?? "", document.id, !document.locked);
    notifyTreeChanged();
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

  const items: MenuItem[] = [];
  // Links can't hold children (backend refuses moves under them).
  if (document.type !== "link") {
    items.push({
      label: t("common.create"),
      children: (["page", "snippet", "link", "folder", "email"] as const).map((kind) => ({
        label:
          kind === "page"
            ? t("tree.kind_page")
            : kind === "snippet"
              ? "Snippet"
              : kind === "link"
                ? "Link"
                : kind === "email"
                  ? t("tree.kind_email")
                  : t("tree.kind_folder"),
        action: () => setCreateKind(kind),
      })),
    });
  }
  items.push(
    { label: t("tree.convert_home"), action: () => setSiteModal(true) },
    {
      label: t("tree.show_links"),
      action: () =>
        openTab({ kind: "document", title: document.path, ref: document.id, panel: "abhaengigkeiten" }),
    },
    { label: t("common.rename"), action: () => void rename() },
    { label: document.locked ? "Sperre aufheben" : "Sperren (Schreibschutz)", action: () => void toggleLock() },
    { label: t("common.delete"), action: () => void remove(), danger: true },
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
            event.dataTransfer.effectAllowed = "move";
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
      if (page.type !== "page") throw new Error(t("tree.errordoc_must_be_page"));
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
            event.dataTransfer.dropEffect = "move";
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

// CreateDocumentModal is the "Anlegen" flow of the document tree: type
// (Seite/Snippet/Link/Ordner), name and — for root nodes — the site.
function CreateDocumentModal({ parentID, siteID, initialKind, onClose }: { parentID: number | null; siteID: number; initialKind: string | null; onClose: () => void }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [sites, setSites] = useState<{ id: number; name: string; key: string }[]>([]);
  const [selectedSite, setSelectedSite] = useState(siteID || 1);
  const [kind, setKind] = useState(initialKind ?? "page");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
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

  const labels: Record<string, string> = {
    page: "Seite",
    snippet: "Snippet",
    link: "Link",
    folder: "Ordner",
    email: "E-Mail",
  };

  const create = async () => {
    if (!key.trim()) {
      setError(t("tree.name_required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createDocument(csrfToken ?? "", {
        site_id: parentID === null ? selectedSite : siteID,
        parent_id: parentID,
        key: key.trim(),
        type: kind,
        language: "de",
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
        <label className="field">
          <span>{t("common.type")}</span>
          <div className="class-groups">
            {(["page", "snippet", "link", "folder"] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`class-option ${kind === option ? "class-option-selected" : ""}`}
                onClick={() => setKind(option)}
              >
                <Icon name={docIcon(option, false)} /> {labels[option]}
              </button>
            ))}
          </div>
        </label>
        {parentID === null && sites.length > 0 && (
          <label className="field">
            <span>Site</span>
            <select value={selectedSite} onChange={(event) => setSelectedSite(Number(event.target.value))}>
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name} ({site.key})
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>{t("tree.name_key")}</span>
          <input
            autoFocus
            data-modal-autofocus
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
        {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

// MainNode is the virtual top node (ID 0) of the document tree
// ("Startseite", editor-style): it is not movable, accepts drops as
// "move to root level", offers Anlegen via right-click and opens the
// default site's home page on click.
function MainNode({ onReload }: { onReload: () => void }) {
  const t = useT();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [createRoot, setCreateRoot] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [sites, setSites] = useState<DocumentSite[]>([]);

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
        <button
          type="button"
          draggable={false}
          className="tree-label tree-main-label"
          onClick={openHome}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY });
          }}
        >
          <Icon name="home" /> <span className="tree-node-name">{t("tree.home")}</span>
        </button>
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            {
              label: t("common.create"),
              children: (["page", "snippet", "link", "folder", "email"] as const).map((kind) => ({
                label:
                  kind === "page"
                    ? "Seite"
                    : kind === "snippet"
                      ? "Snippet"
                      : kind === "link"
                        ? "Link"
                        : kind === "email"
                          ? "E-Mail"
                          : "Ordner",
                action: () => setCreateRoot(kind),
              })),
            },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
      {createRoot && (
        <CreateDocumentModal parentID={null} siteID={1} initialKind={createRoot} onClose={() => setCreateRoot(null)} />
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
  const [results, setResults] = useState<QuickSearchHit[] | null>(null);
  const pagedHits = usePagedList(results ?? [], "", pageSize);
  // Locate request from the document header (ReferenceCMS-style): the
  // ancestor chain is resolved here once, then threaded down.
  const [locateID, setLocateID] = useState<number | null>(null);
  const [locateAncestors, setLocateAncestors] = useState<Document[] | null>(null);
  useEffect(() => {
    const onLocate = (event: Event) => {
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
    return () => window.removeEventListener("tonkago:tree-locate-document", onLocate);
  }, []);
  const clearLocate = useCallback(() => {
    setLocateID(null);
    setLocateAncestors(null);
  }, []);

  const load = useCallback(() => {
    void listRootDocuments().then(setRoots);
    void listSites()
      .then((sites) => setHomeIDs(new Set(sites.flatMap((site) => site.root_document_id === null ? [] : [site.root_document_id]))))
      .catch(() => setHomeIDs(new Set()));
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
            <MainNode onReload={load} />
            {roots.map((document) => (
              <DocNode
                key={document.id}
                document={document}
                homeIDs={homeIDs}
                onReload={load}
                locateID={locateID}
                locateAncestors={locateAncestors}
                onLocateHandled={clearLocate}
              />
            ))}
            {roots.length === 0 && <li className="tree-empty">{t("tree.no_pages")}</li>}
          </ul>
        </SidebarSection>
      )}
    </div>
  );
}
