// Document tree in the content sidebar: pages/snippets with lazy
// children, drag & drop moving, right-click context menu (Anlegen:
// Seite/Snippet/Link/Ordner, rename, lock, delete, Zur Startseite
// umwandeln) and refresh on tree changes.
import { useCallback, useEffect, useRef, useState } from "react";

import { useAuthStore } from "../auth/authStore";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocumentChildren,
  listRootDocuments,
  listSites,
  lockDocument,
  reorderDocuments,
  renameDocument,
  type Document,
  type DocumentSite,
} from "../../api/documents";
import { listLanguages } from "../../api/languages";
import { SidebarSection, TreeContextMenu, notifyTreeChanged, useTreeRefresh, useSectionDirty, type MenuItem } from "./SidebarSection";
import { useOpenTab } from "../workspace/tabRoutes";
import { uiAlert, uiConfirm, uiPrompt } from "../ui/dialogs";
import { Icon } from "../ui/Icon";
import { ElementSelector } from "../ui/ElementSelector";

interface DocNodeProps {
  document: Document;
  homeIDs: Set<number>;
  onReload: () => void;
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

function DocNode({ document, homeIDs, onReload }: DocNodeProps) {
  const [children, setChildren] = useState<Document[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [siteModal, setSiteModal] = useState(false);
  const [createKind, setCreateKind] = useState<string | null>(null);
  const [dropPos, setDropPos] = useState<DropPos | null>(null);
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);

  const toggle = () => {
    if (!expanded && children === null) {
      void listDocumentChildren(document.id).then(setChildren);
    }
    setExpanded(!expanded);
  };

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
    const newKey = await uiPrompt("Neuer Schlüssel", document.key, { title: "Umbenennen" });
    if (!newKey || newKey === document.key) {
      return;
    }
    try {
      await renameDocument(csrfToken ?? "", document.id, newKey);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : "Umbenennen fehlgeschlagen", { title: "Umbenennen fehlgeschlagen" });
    }
  };

  const toggleLock = async () => {
    await lockDocument(csrfToken ?? "", document.id, !document.locked);
    notifyTreeChanged();
  };

  const remove = async () => {
    if (!(await uiConfirm(`„${document.path}“ löschen?`, { title: "Löschen", confirmLabel: "Löschen", danger: true }))) {
      return;
    }
    try {
      await deleteDocument(csrfToken ?? "", document.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : "Löschen fehlgeschlagen", { title: "Löschen fehlgeschlagen" });
    }
  };

  // moveTo sends the move call for one document below a new parent.
  const moveTo = async (sourceID: number, parentID: number | null) => {
    const response = await fetch(`/admin/api/v1/documents/${sourceID}/move`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken ?? "" },
      credentials: "include",
      body: JSON.stringify({ parent_id: parentID }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.error?.message ?? "Verschieben fehlgeschlagen");
    }
  };

  const moveInto = async (sourceID: number) => {
    try {
      await moveTo(sourceID, document.id);
      notifyTreeChanged();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : "Verschieben fehlgeschlagen", { title: "Verschieben fehlgeschlagen" });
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
      void uiAlert(err instanceof Error ? err.message : "Sortieren fehlgeschlagen", { title: "Sortieren fehlgeschlagen" });
    }
  };

  const items: MenuItem[] = [];
  // Links can't hold children (backend refuses moves under them).
  if (document.type !== "link") {
    items.push({
      label: "Anlegen",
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
        action: () => setCreateKind(kind),
      })),
    });
  }
  items.push(
    { label: "Zur Startseite umwandeln", action: () => setSiteModal(true) },
    { label: "Umbenennen", action: () => void rename() },
    { label: document.locked ? "Sperre aufheben" : "Sperren (Schreibschutz)", action: () => void toggleLock() },
    { label: "Löschen", action: () => void remove(), danger: true },
  );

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
      className={dropPos ? `tree-drop-${dropPos}` : ""}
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
          <button type="button" className="tree-toggle" onClick={toggle} aria-expanded={expanded}>
            {expanded ? "▾" : "▸"}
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
          {document.locked && <span className="tree-lock-icon" title="Gesperrt"><Icon name="lock" /></span>}
        </button>
      </div>
      {expanded && children !== null && (
        <ul>
          {children.map((child) => (
            <DocNode key={child.id} document={child} homeIDs={homeIDs} onReload={onReload} />
          ))}
        </ul>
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
    throw new Error("Bitte eine Hauptdomain für die zusätzlichen Domains eingeben.");
  }
  return main ? [main, ...additional] : [];
}

function ErrorDocumentInput({ label, value, onChange, onPending }: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  onPending: (pending: boolean) => void;
}) {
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
          if (active) setError(err instanceof Error ? err.message : "Fehlerdokument konnte nicht geladen werden.");
        });
    }
    return () => { active = false; };
  }, [value]);

  const choose = async (id: number) => {
    if (!Number.isSafeInteger(id) || id < 1) {
      setError("Ungültige Dokument-ID.");
      return;
    }
    const request = ++sequence.current;
    onPending(true);
    setError(null);
    try {
      const page = await getDocument(id);
      if (page.type !== "page") throw new Error("Bitte eine Seite als Fehlerdokument auswählen.");
      if (request === sequence.current) onChange(page.id);
    } catch (err) {
      if (request === sequence.current) {
        setError(err instanceof Error ? err.message : "Seite konnte nicht ausgewählt werden.");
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
            setError("Bitte eine Seite aus dem Dokumentbaum ziehen.");
            return;
          }
          void choose(Number(event.dataTransfer.getData("text/tonkago-document")));
        }}
      >
        <span className="site-error-document-path">{value === null ? "Seite hier ablegen" : path || `#${value}`}</span>
        {value !== null && (
          <button type="button" aria-label={`${label} entfernen`} onClick={() => {
            sequence.current += 1;
            onPending(false);
            onChange(null);
          }}>×</button>
        )}
        <button type="button" aria-label={`${label} auswählen`} onClick={() => setSelectorOpen(true)}>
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
      .catch((err) => setError(err instanceof Error ? err.message : "Sites konnten nicht geladen werden."));
    void listLanguages()
      .then((loaded) => setLanguages(loaded.filter((language) => language.active)))
      .catch((err) => setError(err instanceof Error ? err.message : "Sprachen konnten nicht geladen werden."));
  }, [document.id]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const domainList = siteDomainList(mainDomain, additionalDomains);
      const response = await fetch(site ? `/admin/api/v1/sites/${site.id}` : "/admin/api/v1/sites", {
        method: site ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken ?? "" },
        credentials: "include",
        body: JSON.stringify({
          root_document_id: document.id,
          domains: domainList,
          error_document_id: errorDocumentID,
          error_documents: errorDocuments,
          redirect_to_main_domain: redirectToMainDomain,
          is_default: isDefault,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 409) {
          throw new Error("Die Domain ist bereits zugeordnet oder die Site wurde zwischenzeitlich geändert. Bitte prüfen und erneut versuchen.");
        }
        throw new Error(body.error?.message ?? "Speichern fehlgeschlagen");
      }
      notifyTreeChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop site-modal-backdrop" onClick={onClose} onDragOver={(event) => event.stopPropagation()} onDrop={(event) => event.stopPropagation()}>
      <div className="modal site-modal" role="dialog" aria-label={site ? "Startseite bearbeiten" : "Zur Startseite umwandeln"} onClick={(event) => event.stopPropagation()}>
        <h3>{site ? `Startseite „${document.key}“ bearbeiten` : `„${document.key}“ zur Startseite umwandeln`}</h3>
        <label className="field">
          <span>Hauptdomain</span>
          <input value={mainDomain} onChange={(event) => setMainDomain(event.target.value)} placeholder="example.com" />
        </label>
        <label className="field">
          <span>Zusätzliche Domains (eine pro Zeile)</span>
          <textarea
            rows={3}
            value={additionalDomains}
            onChange={(event) => setAdditionalDomains(event.target.value)}
            placeholder="www.example.com"
          />
        </label>
        <label className="field checkbox-line">
          <span>Als Standard-Startseite verwenden</span>
          <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        </label>
        <p>Ohne Auswahl dient die oberste Startseite im Baum als Standard.</p>
        <label className="field checkbox-line">
          <span>Zusätzliche Domains zur Hauptdomain umleiten</span>
          <input
            type="checkbox"
            checked={redirectToMainDomain}
            onChange={(event) => setRedirectToMainDomain(event.target.checked)}
          />
        </label>
        <fieldset className="field">
          <legend>Fehlerdokumente</legend>
          <ErrorDocumentInput label="Standard-Fehlerdokument" value={errorDocumentID} onChange={setErrorDocumentID}
            onPending={(pending) => setInputPending("default", pending)} />
            {languages.map((language) => (
              <ErrorDocumentInput key={language.code} label={`Fehlerdokument ${language.name} (${language.code})`}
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
        <div className="modal-actions">
          <button type="button" onClick={onClose}>Abbrechen</button>
          <button type="button" className="primary" disabled={busy || !loaded || pendingInputs.size > 0} onClick={() => void save()}>
            {site ? "Speichern" : "Startseite festlegen"}
          </button>
        </div>
      </div>
    </div>
  );
}

// CreateDocumentModal is the "Anlegen" flow of the document tree: type
// (Seite/Snippet/Link/Ordner), name and — for root nodes — the site.
function CreateDocumentModal({ parentID, siteID, initialKind, onClose }: { parentID: number | null; siteID: number; initialKind: string | null; onClose: () => void }) {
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
      setError("Bitte einen Namen eingeben.");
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
      setError(err instanceof Error ? err.message : "Anlegen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Dokument anlegen" onClick={(event) => event.stopPropagation()}>
        <h3>{labels[kind]} anlegen</h3>
        <label className="field">
          <span>Typ</span>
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
          <span>Name (Schlüssel)</span>
          <input
            autoFocus
            value={key}
            onChange={(event) => setKey(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void create();
              }
            }}
            placeholder="z. B. ueber-uns"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>Abbrechen</button>
          <button type="button" className="primary" disabled={busy || !key.trim()} onClick={() => void create()}>
            OK — anlegen und öffnen
          </button>
        </div>
      </div>
    </div>
  );
}

// MainNode is the virtual top node (ID 0) of the document tree
// ("Startseite", editor-style): it is not movable, accepts drops as
// "move to root level", offers Anlegen via right-click and opens the
// default site's home page on click.
function MainNode({ onReload }: { onReload: () => void }) {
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
      openTab({ kind: "document", title: "Startseite", ref: site.root_document_id });
    }
  };

  const moveToRoot = async (sourceID: number) => {
    try {
      const response = await fetch(`/admin/api/v1/documents/${sourceID}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken ?? "" },
        credentials: "include",
        body: JSON.stringify({ parent_id: null }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error?.message ?? "Verschieben fehlgeschlagen");
      }
      notifyTreeChanged();
      onReload();
    } catch (err) {
      void uiAlert(err instanceof Error ? err.message : "Verschieben fehlgeschlagen", { title: "Verschieben fehlgeschlagen" });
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
          <Icon name="home" /> <span className="tree-node-name">Startseite</span>
        </button>
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            {
              label: "Anlegen",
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
  const [roots, setRoots] = useState<Document[]>([]);
  const [homeIDs, setHomeIDs] = useState<Set<number>>(new Set());

  const load = useCallback(() => {
    void listRootDocuments().then(setRoots);
    void listSites()
      .then((sites) => setHomeIDs(new Set(sites.flatMap((site) => site.root_document_id === null ? [] : [site.root_document_id]))))
      .catch(() => setHomeIDs(new Set()));
  }, []);

  useEffect(load, [load]);
  useTreeRefresh(load);

  const pagesDirty = useSectionDirty(["document"]);

  return (
    <div className="tree">
      <SidebarSection title="Seiten" dirty={pagesDirty}>
        <ul>
          <MainNode onReload={load} />
          {roots.map((document) => (
            <DocNode key={document.id} document={document} homeIDs={homeIDs} onReload={load} />
          ))}
          {roots.length === 0 && <li className="tree-empty">Keine Seiten</li>}
        </ul>
      </SidebarSection>
    </div>
  );
}
