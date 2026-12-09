// Element selector modal (editor-style): browse documents, assets and
// objects in lazy trees (or search) and pick one element.
import { useCallback, useEffect, useState } from "react";

import {
  listAssetChildren,
  listRootAssets,
} from "../../api/assets";
import {
  listDocumentChildren,
  listRootDocuments,
  type Document,
} from "../../api/documents";
import { listChildren as listObjectChildren, listRoots as listRootObjects } from "../../api/endpoints";
import type { ObjectNode } from "../../api/types";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { Icon } from "./Icon";

export type ElementSelectorKind = "document" | "asset" | "object";

interface Props {
  open: boolean;
  kinds?: ElementSelectorKind[];
  title?: string;
  selectionError?: string | null;
  closeOnPick?: boolean;
  onClose: () => void;
  onPick: (kind: ElementSelectorKind, id: number, path: string) => void;
}

export interface SelectorNode {
  id: number;
  kind: ElementSelectorKind;
  key: string;
  path: string;
  type: string;
  published?: boolean;
  expandable: boolean;
}

const KIND_LABELS: Record<ElementSelectorKind, string> = {
  document: "Seiten",
  asset: "Assets",
  object: "Objekte",
};

export function ElementSelector({ open, kinds, title, selectionError, closeOnPick = true, onClose, onPick }: Props) {
  const allowed = kinds && kinds.length > 0 ? kinds : (["document", "asset", "object"] as ElementSelectorKind[]);
  const [kind, setKind] = useState<ElementSelectorKind>(allowed[0]);
  const [children, setChildren] = useState<Map<string, SelectorNode[]>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [roots, setRoots] = useState<SelectorNode[]>([]);
  const [selected, setSelected] = useState<SelectorNode | null>(null);
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<QuickSearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // loadRoots loads the top level of the current kind.
  const loadRoots = useCallback(async (): Promise<SelectorNode[]> => {
    if (kind === "document") {
      const rows: Document[] = await listRootDocuments();
      return rows.map((row) => ({
        id: row.id,
        kind: "document" as const,
        key: row.key,
        path: row.path,
        type: row.type,
        published: row.published,
        // Pages, links and folders can have children.
        expandable: row.type === "folder" || row.type === "page" || row.type === "link",
      }));
    }
    if (kind === "asset") {
      const rows = await listRootAssets();
      return rows.map((row) => ({
        id: row.id,
        kind: "asset" as const,
        key: row.filename,
        path: row.path,
        type: row.type,
        expandable: row.type === "folder",
      }));
    }
    const rows: ObjectNode[] = await listRootObjects();
    return rows.map((row) => ({
      id: row.id,
      kind: "object" as const,
      key: row.key,
      path: row.path,
      type: row.type,
      published: row.published,
      expandable: row.type === "folder",
    }));
  }, [kind]);

  // loadChildren fetches the children of one node.
  const loadChildren = useCallback(
    async (node: SelectorNode): Promise<SelectorNode[]> => {
      if (node.kind === "document") {
        const rows = await listDocumentChildren(node.id);
        return rows.map((row) => ({
          id: row.id,
          kind: "document" as const,
          key: row.key,
          path: row.path,
          type: row.type,
          published: row.published,
          expandable: row.type === "folder" || row.type === "page" || row.type === "link",
        }));
      }
      if (node.kind === "asset") {
        const rows = await listAssetChildren(node.id);
        return rows.map((row) => ({
          id: row.id,
          kind: "asset" as const,
          key: row.filename,
          path: row.path,
          type: row.type,
          expandable: row.type === "folder",
        }));
      }
      const rows = await listObjectChildren(node.id);
      return rows.map((row) => ({
        id: row.id,
        kind: "object" as const,
        key: row.key,
        path: row.path,
        type: row.type,
        published: row.published,
        expandable: row.type === "folder",
      }));
    },
    [],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setSelected(null);
    setTerm("");
    setHits(null);
    setExpanded(new Set());
    setChildren(new Map());
    setError(null);
    void loadRoots()
      .then(setRoots)
      .catch((err) => setError(err instanceof Error ? err.message : "Laden fehlgeschlagen"));
  }, [open, kind, loadRoots]);

  // Debounced quick search when the term is long enough.
  useEffect(() => {
    if (!open || term.trim().length < 2) {
      setHits(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void quickSearch(term.trim())
        .then((result) => {
          if (active) {
            setError(null);
            setHits(result.filter((hit) => hit.kind === kind));
          }
        })
        .catch((err) => {
          if (active) {
            setHits([]);
            setError(err instanceof Error ? err.message : "Suche fehlgeschlagen");
          }
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [term, open, kind]);

  const toggle = (node: SelectorNode) => {
    if (!node.expandable) {
      return;
    }
    const nodeKey = `${node.kind}:${node.id}`;
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(nodeKey)) {
        next.delete(nodeKey);
      } else {
        next.add(nodeKey);
      }
      return next;
    });
    if (!children.has(nodeKey)) {
      void loadChildren(node)
        .then((rows) => {
          setChildren((current) => new Map(current).set(nodeKey, rows));
        })
        .catch((err) => setError(err instanceof Error ? err.message : "Laden fehlgeschlagen"));
    }
  };

  const pick = (node: SelectorNode) => {
    onPick(node.kind, node.id, node.path);
    if (closeOnPick) onClose();
  };

  if (!open) {
    return null;
  }

  const renderRows = (nodes: SelectorNode[], depth: number): React.ReactNode[] => {
    const rows: React.ReactNode[] = [];
    for (const node of nodes) {
      const nodeKey = `${node.kind}:${node.id}`;
      const isOpen = expanded.has(nodeKey);
      rows.push(
        <button
          key={nodeKey}
          type="button"
          className={`selector-row ${selected?.id === node.id && selected.kind === node.kind ? "selector-selected" : ""}`}
          style={{ paddingLeft: `${8 + depth * 18}px` }}
          onClick={() => setSelected(node)}
          onDoubleClick={() => pick(node)}
        >
          <span
            className="selector-expander"
            onClick={(event) => {
              event.stopPropagation();
              toggle(node);
            }}
          >
            {node.expandable ? <Icon name={isOpen ? "expand_more" : "chevron_right"} aria-hidden /> : "·"}
          </span>
          <span className="selector-label">
            {node.key}
            {node.published === false && <span className="tree-hint"> (unveröffentlicht)</span>}
          </span>
        </button>,
      );
      if (isOpen && children.has(nodeKey)) {
        rows.push(...renderRows(children.get(nodeKey) ?? [], depth + 1));
      }
    }
    return rows;
  };

  return (
    <div className="search-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="search-modal element-selector"
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Element auswählen"}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="selector-toolbar">
          {allowed.length > 1 &&
            allowed.map((candidate) => (
              <button
                key={candidate}
                type="button"
                className={kind === candidate ? "subnav-active" : ""}
                onClick={() => setKind(candidate)}
              >
                {KIND_LABELS[candidate]}
              </button>
            ))}
          {title && <strong>{title}</strong>}
        </div>
        <input
          type="search"
          className="search-modal-input"
          placeholder="Suchen (mind. 2 Zeichen) oder Baum durchsuchen …"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              onClose();
            }
          }}
        />
        {error && <p role="alert">{error}</p>}
        {selectionError && <p role="alert">{selectionError}</p>}
        <div className="selector-tree">
          {hits !== null
            ? hits.map((hit) => (
                <button
                  key={`${hit.kind}:${hit.id}`}
                  type="button"
                  className={`selector-row ${selected?.id === hit.id && selected.kind === hit.kind ? "selector-selected" : ""}`}
                  onClick={() =>
                    setSelected({
                      id: hit.id,
                      kind: hit.kind as ElementSelectorKind,
                      key: hit.path,
                      path: hit.path,
                      type: "",
                      expandable: false,
                    })
                  }
                  onDoubleClick={() =>
                    pick({
                      id: hit.id,
                      kind: hit.kind as ElementSelectorKind,
                      key: hit.path,
                      path: hit.path,
                      type: "",
                      expandable: false,
                    })
                  }
                >
                  <span className="selector-expander">·</span>
                  <span className="selector-label">{hit.path}</span>
                </button>
              ))
            : renderRows(roots, 0)}
        </div>
        <div className="actions">
          <button type="button" disabled={!selected} onClick={() => selected && pick(selected)}>
            Übernehmen
          </button>
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>
  );
}
