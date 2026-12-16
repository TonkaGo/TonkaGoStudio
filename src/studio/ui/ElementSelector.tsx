// Element selector modal (editor-style, editor-style global element
// search): pages, assets and objects are all picked from the same
// paginated table with preview thumbnails/icons, search and a type
// filter (one window serves image, video, PDF, snippet, relation and
// link pickers); the lazy tree below stays as navigation. The table
// source, type options and preview are driven by the active kind, so
// every picker gets the identical surface without new variants.
import { useT } from "../i18n";
import { useCallback, useEffect, useState } from "react";

import {
  assetGrid,
  listAssetChildren,
  listRootAssets,
} from "../../api/assets";
import {
  documentGrid,
  listDocumentChildren,
  listRootDocuments,
  type Document,
} from "../../api/documents";
import { listChildren as listObjectChildren, listRoots as listRootObjects, objectGrid } from "../../api/endpoints";
import type { ObjectNode } from "../../api/types";
import { searchSelector } from "../../api/search";
import { AssetThumb } from "./AssetThumb";
import { StudioPager } from "./StudioPager";
import { StudioSelect } from "./StudioSelect";
import { VideoAssetThumb } from "./VideoAssetThumb";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export type ElementSelectorKind = "document" | "asset" | "object";
import { StudioSearchInput } from "./StudioFormElements";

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

// Types offered in the type select per kind (folder excluded: folders
// are navigation only). The select narrows the configured picker
// filters further; without picker filters it starts at "all".
const TYPE_OPTIONS: Record<ElementSelectorKind, { value: string; labelKey: string }[]> = {
  document: [
    { value: "", labelKey: "common.all" },
    { value: "document", labelKey: "selector.type_page" },
    { value: "snippet", labelKey: "selector.type_snippet" },
    { value: "link", labelKey: "selector.type_link" },
    { value: "email", labelKey: "selector.type_email" },
  ],
  asset: [
    { value: "", labelKey: "common.all" },
    { value: "image", labelKey: "assets.type_images" },
    { value: "video", labelKey: "assets.type_videos" },
    { value: "document", labelKey: "assets.type_documents" },
    { value: "audio", labelKey: "assets.type_audio" },
    { value: "other", labelKey: "assets.type_other" },
  ],
  object: [
    { value: "", labelKey: "common.all" },
    { value: "object", labelKey: "selector.type_object" },
    { value: "folder", labelKey: "selector.type_folder" },
  ],
};

const SELECTOR_PAGE_SIZE = 10;

function previewURL(node: SelectorNode): string | null {
  return node.kind === "asset" && node.type === "image" ? `/admin/api/v1/assets/${node.id}/thumb/thumb` : null;
}

function nodeTypeIcon(node: SelectorNode): string {
  if (node.kind === "document") {
    switch (node.type) {
      case "folder":
        return "folder";
      case "snippet":
        return "widgets";
      case "link":
        return "link";
      case "email":
        return "mail";
      default:
        return "description";
    }
  }
  if (node.kind === "object") {
    return node.type === "folder" ? "folder" : "category";
  }
  switch (node.type) {
    case "folder":
      return "folder";
    case "video":
      return "movie";
    case "document":
      return "description";
    case "audio":
      return "audio_file";
    default:
      return "image";
  }
}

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
  // Table state (global element search): flat paginated listing with
  // its own search term and type select on top of the tree. Rows are
  // normalized to SelectorNode so one table component serves pages,
  // assets and objects alike.
  const [tableType, setTableType] = useState("");
  const [tablePage, setTablePage] = useState(1);
  const [tableRows, setTableRows] = useState<SelectorNode[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tablePages, setTablePages] = useState(0);
  const configuredTypes = filters?.types?.[kind];
  const types = configuredTypes ?? [];
  const classes = kind === "object" ? filters?.classes ?? [] : [];
  const typesKey = JSON.stringify(configuredTypes);
  const classesKey = JSON.stringify(classes);
  const allowedKey = allowed.join(",");
  // Festgesetzter Typ-Filter je Editable (z. B. Video → nur "video"):
  // Ist der Picker auf genau einen Typ beschränkt, zeigt der
  // Typ-Select nur diese eine Option und ist gesperrt. Mehrere
  // erlaubte Typen bieten zusätzlich "Alle" an; ohne Picker-Filter
  // darf der Nutzer frei wählen. Der effektive Grid-Filter wird
  // immer aus den Picker-Filtern abgeleitet (Load-Effect unten).
  const typeOptions = (() => {
    const all = TYPE_OPTIONS[kind];
    if (!configuredTypes || configuredTypes.length === 0) return all;
    const allowedOptions = all.filter((option) => option.value !== "" && configuredTypes.includes(option.value));
    return configuredTypes.length === 1 ? allowedOptions : [{ value: "", labelKey: "common.all" }, ...allowedOptions];
  })();
  const fixedType = configuredTypes && configuredTypes.length === 1 ? configuredTypes[0] : "";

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
        expandable: row.type === "folder" || row.type === "document" || row.type === "link",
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
          expandable: row.type === "folder" || row.type === "document" || row.type === "link",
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
    setTableType("");
    setTablePage(1);
    let active = true;
    void loadRoots()
      .then((rows) => { if (active) setRoots(rows); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : t("selector.load_failed")); });
    return () => { active = false; };
  }, [open, kind, loadRoots]);

  // Global element search table: flat, paginated listing across all
 // folders (editor-style), driven by the active kind. The type
  // select narrows the picker filters; search matches name/path via
  // the kind's grid endpoint. Objects additionally honour the
  // configured class filter (first class, like the tree picker).
  useEffect(() => {
    if (!open) {
      return;
    }
    const configured = filters?.types?.[kind] ?? [];
    // Festgesetzter Picker-Typ gewinnt immer (Video-Editable → nur
    // Videos); sonst darf der Typ-Select innerhalb der erlaubten
    // Typen eingrenzen, nie aber darüber hinaus.
    const effectiveType = fixedType || (tableType && (!configured.length || configured.includes(tableType)) ? tableType : "");
    let active = true;
    const timer = window.setTimeout(() => {
      const load = async (): Promise<{ rows: SelectorNode[]; total: number; pages: number; page: number }> => {
        if (kind === "asset") {
          const result = await assetGrid({
            q: term.trim() || undefined,
            type: effectiveType || undefined,
            sort: "filename",
            dir: "asc",
            page: tablePage,
            per_page: SELECTOR_PAGE_SIZE,
          });
          return {
            rows: result.items.map((asset) => ({
              id: asset.id, kind: "asset" as const, key: asset.filename,
              path: asset.path, type: asset.type, expandable: asset.type === "folder",
            })),
            total: result.total, pages: result.pages, page: result.page,
          };
        }
        if (kind === "document") {
          const result = await documentGrid({
            q: term.trim() || undefined,
            type: effectiveType || undefined,
            page: tablePage,
            per_page: SELECTOR_PAGE_SIZE,
          });
          return {
            rows: result.items.map((row: Document) => ({
              id: row.id, kind: "document" as const, key: row.key,
              path: row.path, type: row.type, published: row.published,
              expandable: row.type === "folder" || row.type === "document" || row.type === "link",
            })),
            total: result.total, pages: result.pages, page: result.page,
          };
        }
        const result = await objectGrid({
          class: classes[0],
          q: term.trim() || undefined,
          page: tablePage,
          per_page: SELECTOR_PAGE_SIZE,
        });
        return {
          rows: result.items.map((row) => ({
            id: row.id, kind: "object" as const, key: row.key,
            path: row.path, type: "object", classKey: row.class, className: row.class,
            published: row.published, expandable: false,
          })),
          total: result.total, pages: result.pages, page: result.page,
        };
      };
      void load()
        .then((result) => {
          if (!active) return;
          setError(null);
          setTableRows(result.rows);
          setTableTotal(result.total);
          setTablePages(result.pages);
          if (result.page !== tablePage) setTablePage(result.page);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : t("selector.search_failed"));
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, term, tableType, tablePage, typesKey, classesKey]);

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
        <div className="selector-search-row">
          <StudioSearchInput
            className="search-modal-input"
            placeholder={t(kind === "asset" ? "selector.search_assets_placeholder" : "selector.search_placeholder")}
            aria-label={t(kind === "asset" ? "selector.search_assets_placeholder" : "selector.search_placeholder")}
            clearLabel={t(kind === "asset" ? "selector.search_assets_placeholder" : "selector.search_placeholder")}
            value={term}
            onChange={(event) => { setTerm(event.target.value); setTablePage(1); }}
          />
          <span title={fixedType ? t("selector.fixed_type_hint") : undefined}>
            <StudioSelect
              ariaLabel={t("selector.type_label")}
              value={fixedType || tableType}
              disabled={Boolean(fixedType)}
              options={typeOptions.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
              onChange={(value) => { setTableType(value); setTablePage(1); }}
            />
          </span>
        </div>
        {error && <p role="alert">{error}</p>}
        {selectionError && <p role="alert">{selectionError}</p>}
        <>
            <div className="selector-table-wrap">
              <table className="selector-table">
                <thead>
                  <tr>
                    <th className="selector-col-preview" aria-label={t("selector.preview_column")} />
                    <th>{t("selector.name_column")}</th>
                    <th>{t("selector.type_column")}</th>
                    <th>{t("selector.path_column")}</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((node) => {
                    const canPick = selectable(node);
                    const isSelected = selected?.id === node.id && selected.kind === node.kind;
                    const preview = previewURL(node);
                    return (
                      <tr
                        key={`${node.kind}:${node.id}`}
                        className={`${canPick ? "selector-table-row" : "selector-table-row-navigation"} ${isSelected ? "selector-selected" : ""}`}
                        aria-label={!canPick ? `${node.key} (nur Navigation)` : undefined}
                        onClick={() => { if (canPick) setSelected(node); else toggle(node); }}
                        onDoubleClick={() => pick(node)}
                      >
                        <td className="selector-col-preview">
                          {node.kind === "asset" && node.type === "video" ? (
                            <VideoAssetThumb assetID={node.id} configName="poster" label={node.key} />
                          ) : (
                            <AssetThumb src={preview} icon={nodeTypeIcon(node)} label={node.key} />
                          )}
                        </td>
                        <td className="selector-node-name">
                          {node.key}
                          {node.published === false && <span className="tree-hint"> {t("selector.unpublished")}</span>}
                        </td>
                        <td><span className="selector-type-badge">{node.type}</span></td>
                        <td className="selector-node-path">{node.path}</td>
                      </tr>
                    );
                  })}
                  {tableRows.length === 0 && (
                    <tr><td colSpan={4} className="selector-empty">{t("selector.no_results")}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <StudioPager
              page={tablePage}
              pages={tablePages}
              onPage={setTablePage}
              text={t("selector.page_of", { page: tablePage, pages: Math.max(tablePages, 1), total: tableTotal })}
            />
            <details className="selector-tree-details">
              <summary>{t("selector.browse_tree")}</summary>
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
            </details>
          </>
    </Modal>
  );
}
