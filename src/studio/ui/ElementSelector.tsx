// Element selector modal (editor-style, editor-style global element
// search): pages, assets and objects are all picked from the same
// paginated table with preview thumbnails/icons, search and a type
// filter (one window serves image, video, PDF, snippet, relation and
// link pickers). Without a search term the table browses the folders
// (folders first, breadcrumb on top); a term searches all folders. The
// studio trees stay usable beside the dialog and accept drag & drop
// into it (sidebarDrop). The table
// source, type options and preview are driven by the active kind, so
// every picker gets the identical surface without new variants.
import { useT } from "../i18n";
import { useCallback, useEffect, useState } from "react";

import {
  assetGrid,
  getAsset,
  listAssetChildren,
  listRootAssets,
} from "../../api/assets";
import {
  documentGrid,
  getDocument,
  listDocumentChildren,
  listRootDocuments,
  type Document,
} from "../../api/documents";
import { getObject, listChildren as listObjectChildren, listRoots as listRootObjects, objectGrid } from "../../api/endpoints";
import type { ObjectNode } from "../../api/types";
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
  /**
   * Keep the studio trees visible next to the dialog and accept
   * elements dragged from them (default on; off covers everything).
   */
  sidebarDrop?: boolean;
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

// MIME types the studio trees set when an element is dragged.
export const DRAG_TYPES: Record<ElementSelectorKind, string> = {
  document: "text/tonkago-document",
  asset: "text/tonkago-asset",
  object: "text/tonkago-object",
};

/** The first allowed element kind a drag carries, or null. */
export function draggedElementKind(types: readonly string[], allowed: readonly ElementSelectorKind[]): ElementSelectorKind | null {
  return allowed.find((candidate) => types.includes(DRAG_TYPES[candidate])) ?? null;
}

// A row the table can open: folders, and pages or objects with children.
function isNavigable(node: SelectorNode): boolean {
  return node.expandable;
}

export function ElementSelector({ open, kinds, filters, title, selectionError, closeOnPick = true, sidebarDrop = true, onClose, onPick }: Props) {
  const t = useT();
  const [dropActive, setDropActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const allowed = kinds && kinds.length > 0 ? kinds : (["document", "asset", "object"] as ElementSelectorKind[]);
  const [kind, setKind] = useState<ElementSelectorKind>(allowed[0]);
  const [selected, setSelected] = useState<SelectorNode | null>(null);
  const [term, setTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Browsing: the table lists the open folder (folders first, opened by
  // double-click or the arrow); the breadcrumb leads back up. A search
  // term switches the table to the global search across all folders.
  const [trail, setTrail] = useState<SelectorNode[]>([]);
  const [folderRows, setFolderRows] = useState<SelectorNode[] | null>(null);
  const [tableType, setTableType] = useState("");
  const [tablePage, setTablePage] = useState(1);
  const [tableRows, setTableRows] = useState<SelectorNode[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tablePages, setTablePages] = useState(0);
  const configuredTypes = filters?.types?.[kind];
  const classes = kind === "object" ? filters?.classes ?? [] : [];
  const typesKey = JSON.stringify(configuredTypes);
  const classesKey = JSON.stringify(classes);
  const allowedKey = allowed.join(",");
  const searching = term.trim() !== "";
  const folder = trail.length > 0 ? trail[trail.length - 1] : null;
  // Festgesetzter Typ-Filter je Editable (z. B. Video → nur "video"):
  // Ist der Picker auf genau einen Typ beschränkt, zeigt der
  // Typ-Select nur diese eine Option und ist gesperrt. Mehrere
  // erlaubte Typen bieten zusätzlich "Alle" an; ohne Picker-Filter
  // darf der Nutzer frei wählen.
  const typeOptions = (() => {
    const all = TYPE_OPTIONS[kind];
    if (!configuredTypes || configuredTypes.length === 0) return all;
    const allowedOptions = all.filter((option) => option.value !== "" && configuredTypes.includes(option.value));
    return configuredTypes.length === 1 ? allowedOptions : [{ value: "", labelKey: "common.all" }, ...allowedOptions];
  })();
  const fixedType = configuredTypes && configuredTypes.length === 1 ? configuredTypes[0] : "";
  const configured = configuredTypes ?? [];
  const effectiveType = fixedType || (tableType && (!configured.length || configured.includes(tableType)) ? tableType : "");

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

  // loadFolder lists one level of the current kind (null = top level).
  const loadFolder = useCallback(async (parent: SelectorNode | null): Promise<SelectorNode[]> => {
    if (kind === "document") {
      const rows: Document[] = parent ? await listDocumentChildren(parent.id) : await listRootDocuments();
      return rows.map((row) => ({
        id: row.id, kind: "document" as const, key: row.key, path: row.path, type: row.type, published: row.published,
        expandable: row.type === "folder" || (row.child_count ?? 0) > 0,
      }));
    }
    if (kind === "asset") {
      const rows = parent ? await listAssetChildren(parent.id) : await listRootAssets();
      return rows.map((row) => ({
        id: row.id, kind: "asset" as const, key: row.filename, path: row.path, type: row.type,
        expandable: row.type === "folder",
      }));
    }
    const rows: ObjectNode[] = parent ? await listObjectChildren(parent.id) : await listRootObjects();
    return rows.map((row) => ({
      id: row.id, kind: "object" as const, key: row.key, path: row.path, type: row.type,
      classKey: row.class_key, className: row.class_name, published: row.published,
      expandable: row.type === "folder" || (row.child_count ?? 0) > 0,
    }));
  }, [kind]);

  useEffect(() => {
    if (!open) return;
    setSelected(null);
    setTerm("");
    setTrail([]);
    setError(null);
    setTableType("");
    setTablePage(1);
  }, [open, kind]);

  // Browse: load the open folder.
  useEffect(() => {
    if (!open || searching) return;
    let active = true;
    setFolderRows(null);
    void loadFolder(folder)
      .then((rows) => { if (active) { setError(null); setFolderRows(rows); } })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : t("selector.load_failed")); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, searching, folder?.kind, folder?.id, loadFolder]);

  // Search: flat, paginated listing across all folders via the kind's
  // grid endpoint. The type select narrows the picker filters; objects
  // additionally honour the configured class filter (first class).
  useEffect(() => {
    if (!open || !searching) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const load = async (): Promise<{ rows: SelectorNode[]; total: number; pages: number; page: number }> => {
        if (kind === "asset") {
          const result = await assetGrid({
            q: term.trim(), type: effectiveType || undefined, sort: "filename", dir: "asc",
            page: tablePage, per_page: SELECTOR_PAGE_SIZE,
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
          const result = await documentGrid({ q: term.trim(), type: effectiveType || undefined, page: tablePage, per_page: SELECTOR_PAGE_SIZE });
          return {
            rows: result.items.map((row: Document) => ({
              id: row.id, kind: "document" as const, key: row.key,
              path: row.path, type: row.type, published: row.published,
              expandable: row.type === "folder",
            })),
            total: result.total, pages: result.pages, page: result.page,
          };
        }
        const result = await objectGrid({ class: classes[0], q: term.trim(), page: tablePage, per_page: SELECTOR_PAGE_SIZE });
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

  // Browse rows: navigable entries first, then the elements the picker
  // accepts (type select applied); paged on the client.
  const browseRows = (() => {
    if (!folderRows) return [];
    const navigable = folderRows.filter(isNavigable);
    const items = folderRows.filter((node) => !isNavigable(node) && selectable(node)
      && (!effectiveType || node.type === effectiveType));
    return [...navigable, ...items];
  })();
  const browsePages = Math.max(1, Math.ceil(browseRows.length / SELECTOR_PAGE_SIZE));
  const visibleRows = searching
    ? tableRows
    : browseRows.slice((Math.min(tablePage, browsePages) - 1) * SELECTOR_PAGE_SIZE, Math.min(tablePage, browsePages) * SELECTOR_PAGE_SIZE);
  const pages = searching ? tablePages : browsePages;
  const total = searching ? tableTotal : browseRows.length;

  const openFolder = (node: SelectorNode) => {
    setTrail((current) => [...current, node]);
    setTablePage(1);
    setSelected(null);
  };
  const goTo = (depth: number) => {
    setTrail((current) => current.slice(0, depth));
    setTablePage(1);
    setSelected(null);
  };

  const pick = (node: SelectorNode) => {
    if (!selectable(node)) return;
    onPick(node.kind, node.id, node.path);
    if (closeOnPick) onClose();
  };

  // Drag & drop from the studio trees (the sidebar stays usable next to
  // the dialog): the dropped element is loaded, checked against the
  // picker filters and picked like a double-click.
  const draggedKind = (types: readonly string[]) => draggedElementKind(types, allowed);
  const dropElement = async (dropKind: ElementSelectorKind, id: number) => {
    setDropError(null);
    try {
      let node: SelectorNode;
      if (dropKind === "asset") {
        const asset = await getAsset(id);
        node = { id, kind: "asset", key: asset.filename, path: asset.path, type: asset.type, expandable: false };
      } else if (dropKind === "document") {
        const document = await getDocument(id);
        node = { id, kind: "document", key: document.key, path: document.path, type: document.type, published: document.published, expandable: false };
      } else {
        const { object } = await getObject(id);
        node = {
          id, kind: "object", key: object.key, path: object.path, type: object.type,
          classKey: object.class_key, className: object.class_name, published: object.published, expandable: false,
        };
      }
      const folderAllowed = filters?.types?.[node.kind]?.includes("folder") ?? false;
      if (!selectable(node) || (node.type === "folder" && !folderAllowed)) {
        setDropError(t("selector.drop_not_allowed", { name: node.key || node.path }));
        return;
      }
      pick(node);
    } catch (err) {
      setDropError(err instanceof Error ? err.message : t("selector.load_failed"));
    }
  };

  if (!open) {
    return null;
  }

  return (
    <Modal
      title={title ?? t("selector.pick_element")}
      onClose={onClose}
      className="element-selector"
      keepSidebar={sidebarDrop}
      footer={
        <>
          {selected && <span className="selector-footer-selection" title={selected.path}><Icon name={nodeTypeIcon(selected)} aria-hidden /> {selected.path}</span>}
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="primary" disabled={!selected || !selectable(selected)} onClick={() => selected && pick(selected)}>
            {t("common.apply")}
          </button>
        </>
      }
    >
      <div
        className={`selector-dropzone${dropActive ? " is-drop-active" : ""}`}
        onDragOver={sidebarDrop ? (event) => {
          if (!draggedKind(event.dataTransfer.types)) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "copy";
          if (!dropActive) setDropActive(true);
        } : undefined}
        onDragLeave={sidebarDrop ? (event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false);
        } : undefined}
        onDrop={sidebarDrop ? (event) => {
          const dropKind = draggedKind(event.dataTransfer.types);
          setDropActive(false);
          if (!dropKind) return;
          event.preventDefault();
          event.stopPropagation();
          const id = Number(event.dataTransfer.getData(DRAG_TYPES[dropKind]));
          if (id > 0) void dropElement(dropKind, id);
        } : undefined}
      >
        {allowed.length > 1 && (
          <div className="selector-kinds" role="tablist" aria-label={t("selector.type_label")}>
            {allowed.map((candidate) => (
              <button
                key={candidate}
                type="button"
                role="tab"
                aria-selected={kind === candidate}
                className={`selector-kind${kind === candidate ? " is-active" : ""}`}
                onClick={() => setKind(candidate)}
              >
                <Icon name={candidate === "document" ? "description" : candidate === "asset" ? "photo_library" : "category"} aria-hidden />
                {t(`selector.kind_${candidate}`)}
              </button>
            ))}
          </div>
        )}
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
        {error && <p role="alert" className="selector-alert">{error}</p>}
        {(selectionError || dropError) && <p role="alert" className="selector-alert">{selectionError || dropError}</p>}
        <nav className="selector-breadcrumb" aria-label={t("selector.location")}>
          {searching ? (
            <span className="selector-breadcrumb-info"><Icon name="travel_explore" aria-hidden /> {t("selector.search_everywhere")}</span>
          ) : (
            <>
              <button type="button" className="selector-crumb-up" disabled={trail.length === 0}
                aria-label={t("selector.folder_up")} title={t("selector.folder_up")} onClick={() => goTo(trail.length - 1)}>
                <Icon name="arrow_upward" aria-hidden />
              </button>
              <ol>
                <li>
                  <button type="button" className={trail.length === 0 ? "is-current" : undefined} onClick={() => goTo(0)}>
                    <Icon name="home" aria-hidden /> {t(`selector.kind_${kind}`)}
                  </button>
                </li>
                {trail.map((node, index) => (
                  <li key={`${node.kind}:${node.id}`}>
                    <Icon name="chevron_right" aria-hidden />
                    <button type="button" className={index === trail.length - 1 ? "is-current" : undefined} onClick={() => goTo(index + 1)}>
                      {node.key}
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </nav>
        <div className="selector-table-wrap">
          <table className="selector-table">
            <thead>
              <tr>
                <th className="selector-col-preview" aria-label={t("selector.preview_column")} />
                <th>{t("selector.name_column")}</th>
                <th>{t("selector.type_column")}</th>
                <th>{searching ? t("selector.path_column") : ""}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((node) => {
                const canPick = selectable(node);
                const navigable = !searching && isNavigable(node);
                const isSelected = selected?.id === node.id && selected.kind === node.kind;
                const preview = previewURL(node);
                return (
                  <tr
                    key={`${node.kind}:${node.id}`}
                    className={`${navigable ? "selector-table-row-folder" : canPick ? "selector-table-row" : "selector-table-row-navigation"} ${isSelected ? "selector-selected" : ""}`}
                    title={navigable ? t("selector.open_folder_hint") : undefined}
                    onClick={() => { if (canPick) setSelected(node); else if (navigable) openFolder(node); }}
                    onDoubleClick={() => { if (navigable) openFolder(node); else pick(node); }}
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
                    <td className={searching ? "selector-node-path" : "selector-node-open"}>
                      {searching ? node.path : navigable && (
                        <button type="button" className="selector-open-folder" aria-label={t("selector.open_folder", { name: node.key })}
                          title={t("selector.open_folder", { name: node.key })}
                          onClick={(event) => { event.stopPropagation(); openFolder(node); }}>
                          <Icon name="chevron_right" aria-hidden />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visibleRows.length === 0 && (
                <tr><td colSpan={4} className="selector-empty">
                  {!searching && folderRows === null ? t("common.loading") : searching ? t("selector.no_results") : t("selector.folder_empty")}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <StudioPager
          page={Math.min(tablePage, Math.max(pages, 1))}
          pages={pages}
          onPage={setTablePage}
          text={t("selector.page_of", { page: Math.min(tablePage, Math.max(pages, 1)), pages: Math.max(pages, 1), total })}
        />
        {sidebarDrop && (
          <p className="selector-drop-hint"><Icon name="drag_pan" aria-hidden /> {t("selector.sidebar_drop_hint")}</p>
        )}
        {dropActive && (
          <div className="selector-drop-overlay" aria-hidden="true">
            <Icon name="place_item" aria-hidden />
            <strong>{t("selector.drop_here")}</strong>
          </div>
        )}
      </div>
    </Modal>
  );
}
