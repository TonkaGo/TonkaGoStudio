// Element selector modal (editor-style): browse documents, assets and
// objects in lazy trees (or search) and pick one element.
import { useT } from "../i18n";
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
import { searchSelector } from "../../api/search";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export type ElementSelectorKind = "document" | "asset" | "object";

export interface ElementSelectorFilters {
  types?: Partial<Record<ElementSelectorKind, string[]>>;
  classes?: string[];
}

interface Props {
  open: boolean;
  kinds?: ElementSelectorKind[];
  title?: string;
  selectionError?: string | null;
  closeOnPick?: boolean;
  filters?: ElementSelectorFilters;
  onClose: () => void;
  onPick: (kind: ElementSelectorKind, id: number, path: string) => void;
}

export interface SelectorNode {
  id: number;
  kind: ElementSelectorKind;
  key: string;
  path: string;
  type: string;
  classKey?: string | null;
  className?: string | null;
  published?: boolean;
  expandable: boolean;
}

const KIND_LABELS: Record<ElementSelectorKind, string> = {
  document: "Seiten",
  asset: "Assets",
  object: "Objekte",
};

export function ElementSelector({ open, kinds, filters, title, selectionError, closeOnPick = true, onClose, onPick }: Props) {
  const t = useT();
  const allowed = kinds && kinds.length > 0 ? kinds : (["document", "asset", "object"] as ElementSelectorKind[]);
  const [kind, setKind] = useState<ElementSelectorKind>(allowed[0]);
  const [children, setChildren] = useState<Map<string, SelectorNode[]>>(new Map());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [roots, setRoots] = useState<SelectorNode[]>([]);
  const [selected, setSelected] = useState<SelectorNode | null>(null);
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<SelectorNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const configuredTypes = filters?.types?.[kind];
  const types = configuredTypes ?? [];
  const classes = kind === "object" ? filters?.classes ?? [] : [];
  const typesKey = JSON.stringify(configuredTypes);
  const classesKey = JSON.stringify(classes);
  const allowedKey = allowed.join(",");

  useEffect(() => {
    if (!allowed.includes(kind)) setKind(allowed[0]);
  }, [allowedKey, kind]);

  const selectable = (node: SelectorNode) => {
    const allowedTypes = filters?.types?.[node.kind];
    if (allowedTypes && !allowedTypes.includes(node.type)) return false;
    if (node.kind === "object" && node.type === "object" && filters?.classes?.length) {
      return filters.classes.some((value) => value === node.classKey || value === node.className);
    }
    return true;
  };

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
      classKey: row.class_key,
      className: row.class_name,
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
        classKey: row.class_key,
        className: row.class_name,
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
    let active = true;
    void loadRoots()
      .then((rows) => { if (active) setRoots(rows); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : t("selector.load_failed")); });
    return () => { active = false; };
  }, [open, kind, loadRoots]);

  // Debounced quick search when the term is long enough.
  useEffect(() => {
    if (!open || term.trim().length < 2) {
      setHits(null);
      return;
    }
    setSelected(null);
    setHits([]);
    if (configuredTypes && configuredTypes.length === 0) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void searchSelector(term.trim(), kind, types, classes)
        .then((result) => {
          if (active) {
            setError(null);
            setHits(result.map((hit) => ({
              id: hit.id, kind: hit.kind, key: hit.title || hit.path, path: hit.path,
              type: hit.type, classKey: hit.class_key, className: hit.class_name,
              published: hit.kind === "asset" ? undefined : hit.published, expandable: false,
            })));
          }
        })
        .catch((err) => {
          if (active) {
            setHits([]);
            setError(err instanceof Error ? err.message : t("selector.search_failed"));
          }
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [term, open, kind, typesKey, classesKey]);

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
        .catch((err) => setError(err instanceof Error ? err.message : t("selector.load_failed")));
    }
  };

  const pick = (node: SelectorNode) => {
    if (!selectable(node)) return;
    onPick(node.kind, node.id, node.path);
    if (closeOnPick) onClose();
  };

  if (!open) {
    return null;
  }

  const renderRows = (nodes: SelectorNode[], depth: number): React.ReactNode[] => {
    const rows: React.ReactNode[] = [];
    for (const node of nodes) {
      const canPick = selectable(node);
      if (!canPick && !node.expandable) continue;
      const nodeKey = `${node.kind}:${node.id}`;
      const isOpen = expanded.has(nodeKey);
      rows.push(
        <button
          key={nodeKey}
          type="button"
          className={`selector-row ${!canPick ? "selector-navigation" : ""} ${selected?.id === node.id && selected.kind === node.kind ? "selector-selected" : ""}`}
          aria-label={!canPick ? `${node.key} (nur Navigation)` : undefined}
          aria-expanded={node.expandable ? isOpen : undefined}
          style={{ paddingLeft: `${8 + depth * 18}px` }}
          onClick={() => { if (canPick) setSelected(node); else toggle(node); }}
          onDoubleClick={() => pick(node)}
          onKeyDown={(event) => {
            if (node.expandable && ((event.key === "ArrowRight" && !isOpen) || (event.key === "ArrowLeft" && isOpen))) {
              event.preventDefault();
              toggle(node);
            }
          }}
        >
          <span
            className="selector-expander"
            aria-hidden="true"
            onClick={(event) => {
              event.stopPropagation();
              toggle(node);
            }}
          >
            {node.expandable ? <Icon name={isOpen ? "expand_more" : "chevron_right"} aria-hidden /> : "·"}
          </span>
          <span className="selector-label">
            {node.key}
            {node.published === false && <span className="tree-hint"> {t("selector.unpublished")}</span>}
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
    <Modal title={title ?? t("selector.pick_element")} onClose={onClose} className="element-selector" footer={
      <>
        <button type="button" onClick={onClose}>{t("common.cancel")}</button>
        <button type="button" className="primary" disabled={!selected || !selectable(selected)} onClick={() => selected && pick(selected)}>
          {t("common.apply")}
        </button>
      </>
    }>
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
        </div>
        <input
          type="search"
          className="search-modal-input"
          placeholder={t("selector.search_placeholder")}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        {selectionError && <p role="alert">{selectionError}</p>}
        <div className="selector-tree">
          {hits !== null
            ? hits.filter(selectable).map((hit) => (
                <button
                  key={`${hit.kind}:${hit.id}`}
                  type="button"
                  className={`selector-row ${selected?.id === hit.id && selected.kind === hit.kind ? "selector-selected" : ""}`}
                  onClick={() => setSelected(hit)}
                  onDoubleClick={() => pick(hit)}
                >
                  <span className="selector-expander" aria-hidden="true">·</span>
                  <span className="selector-label">{hit.path}</span>
                </button>
              ))
            : renderRows(roots, 0)}
        </div>
    </Modal>
  );
}
