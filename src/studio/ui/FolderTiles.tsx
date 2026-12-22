// FolderTiles: the preview tiles of the document and asset grids.
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";

import { useT } from "../i18n";

export interface FolderOverviewItem {
  id: number;
  name: string;
  /** Secondary line (path, file type). */
  sub?: string;
  /** Label for the type filter and the list "type" column. */
  typeLabel: string;
  isFolder: boolean;
  /** Preview tile content (thumbnail or icon). */
  preview: ReactNode;
  /** Short facts under the name (size, dimensions ...). */
  meta?: ReactNode;
  /** Status pill (published / draft ...). */
  status?: ReactNode;
  updatedAt?: string;
}

export function FolderTiles({ items, loading, empty, onOpen, onItemContextMenu }: {
  items: FolderOverviewItem[];
  loading: boolean;
  empty: string;
  onOpen: (item: FolderOverviewItem) => void;
  onItemContextMenu?: (item: FolderOverviewItem, event: ReactMouseEvent) => void;
}) {
  const t = useT();
  if (loading || items.length === 0) {
    return <p className="folder-tiles-empty">{loading ? t("common.loading") : empty}</p>;
  }
  return (
    <ul className="folder-tiles">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className={`folder-tile${item.isFolder ? " is-folder" : ""}`}
            title={item.sub ?? item.name}
            onClick={() => onOpen(item)}
            onContextMenu={onItemContextMenu ? (event) => { event.preventDefault(); onItemContextMenu(item, event); } : undefined}
          >
            <span className="folder-tile-preview">{item.preview}</span>
            <span className="folder-tile-body">
              <strong>{item.name}</strong>
              <span className="folder-tile-meta">{item.meta ?? item.typeLabel}</span>
            </span>
            {item.status && <span className="folder-tile-status">{item.status}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
