// Asset grid tab (editor-style): table of all assets recursively with
// search, type filter, sortable columns, pagination, row selection and
// batch actions (CSV export, delete). A row click opens the asset tab.
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import { apiJson } from "../../../api/client";
import { assetGrid, deleteAsset, type Asset } from "../../../api/assets";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { deleteSequential, exportCSV, failureSummary } from "../../shared/gridBatch";
import { messageOf } from "../../shared/messages";
import { AssetThumb } from "../../ui/AssetThumb";
import { FolderPreview } from "../../ui/FolderPreview";
import { VideoAssetThumb } from "../../ui/VideoAssetThumb";
import { Icon } from "../../ui/Icon";
import { uiConfirm } from "../../ui/dialogs";
import { StudioSearchInput } from "../../ui/StudioFormElements";

// thumbnailURL serves the small thumbnail of an image asset via the
// admin API (requires authentication, no public reference check).
// Videos have no image thumbnail; their poster frame comes from the
// video rendition pipeline (see VideoAssetThumb).
export function thumbnailURL(asset: Asset): string | null {
  if (asset.type !== "image") {
    return null;
  }
  return `/admin/api/v1/assets/${asset.id}/thumb/thumb`;
}

// videoPosterURL serves the poster frame of a video asset under a
// named video thumbnail config. The first request triggers the
// background rendering (404 until the rendition is done).
export function videoPosterURL(asset: Asset, configName: string): string {
  return `/admin/api/v1/assets/${asset.id}/video-poster/${configName}`;
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

type SortColumn = "" | "filename" | "size" | "updated";

export function AssetGridTab() {
  const t = useT();
  const typeFilters: { value: string; label: string }[] = [
    { value: "", label: t("common.all") },
    { value: "image", label: t("assets.type_images") },
    { value: "document", label: t("assets.type_documents") },
    { value: "video", label: t("assets.type_videos") },
    { value: "audio", label: t("assets.type_audio") },
    { value: "other", label: t("assets.type_other") },
    { value: "folder", label: t("assets.type_folder") },
  ];
  const openTab = useOpenTab();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  // First video thumbnail config (for poster previews of videos);
  // null when none exists (videos then show the movie placeholder).
  const [videoPosterConfig, setVideoPosterConfig] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ name: string }[]>("/video-thumbnails")
      .then((configs) => {
        if (!cancelled && configs.length > 0) {
          setVideoPosterConfig(configs[0].name);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const [items, setItems] = useState<Asset[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState<SortColumn>("");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await assetGrid({
        q: query.trim() || undefined,
        type: typeFilter || undefined,
        sort: sort || undefined,
        dir: sort ? dir : undefined,
        page,
        per_page: 25,
      });
      setItems(result.items);
      setTotal(result.total);
      setPages(Math.max(result.pages, 1));
      setPage(result.page);
      // Selections vanish when the data changes (editor clears the
      // selection on grid refresh too).
      setSelected(new Set());
    } catch (err) {
      setError(messageOf(err));
    }
  }, [query, typeFilter, sort, dir, page]);

  useEffect(() => {
    void load();
  }, [load]);

  // toggleSort flips the direction on the second click.
  const toggleSort = (column: SortColumn) => {
    if (sort === column) {
      setDir(dir === "asc" ? "desc" : "asc");
    } else {
      setSort(column);
      setDir("asc");
    }
  };

  const sortIndicator = (column: SortColumn) => {
    const active = sort === column;
    const label = !active ? "Nicht sortiert" : dir === "asc" ? "Aufsteigend" : "Absteigend";
    return <span role="img" aria-label={label}><Icon name={!active ? "unfold_more" : dir === "asc" ? "arrow_upward" : "arrow_downward"} aria-hidden /></span>;
  };

  // toggleRow flips one row's selection.
  const toggleRow = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelected = items.length > 0 && items.every((asset) => selected.has(asset.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((asset) => asset.id)));
    }
  };

  // exportPageCSV downloads the current page (Grid 2.0 batch action).
  const exportPageCSV = () => {
    exportCSV(
      `assets-seite-${page}.csv`,
      ["ID", "Name", "Pfad", "Typ", "Größe (Byte)", "Geändert"],
      items.map((asset) => [
        String(asset.id), asset.filename, asset.path, asset.type, String(asset.size_bytes), asset.updated_at,
      ]),
    );
  };

  // batchDelete removes the selected assets sequentially.
  const batchDelete = async () => {
    if (selected.size === 0) {
      return;
    }
    if (!(await uiConfirm(t("assets.batch_delete_confirm", { count: selected.size }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBatchBusy(true);
    setNotice(null);
    setError(null);
    const ids = [...selected];
    const progress = await deleteSequential(ids, (id) => deleteAsset(csrfToken ?? "", id), (current) => {
      setBatchProgress(`${current.done}/${current.total}`);
    });
    setBatchBusy(false);
    setBatchProgress(null);
    if (progress.failures.length > 0) {
      setError(t("common.batch_failures", { count: progress.failures.length, count2: ids.length, summary: failureSummary(progress.failures) }));
    } else {
      setNotice(t("assets.batch_deleted", { count: ids.length }));
    }
    void load();
  };

  return (
    <div className="grid-tab">
      <h2>Assets</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <div className="grid-toolbar">
        <StudioSearchInput
          placeholder={t("assets.search_placeholder")}
          aria-label={t("assets.search_placeholder")}
          clearLabel={t("assets.search_placeholder")}
          value={query}
          onChange={(event) => {
            setPage(1);
            setQuery(event.target.value);
          }}
        />
        <select
          value={typeFilter}
          onChange={(event) => {
            setPage(1);
            setTypeFilter(event.target.value);
          }}
        >
          {typeFilters.map((filter) => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </select>
        <span className="grid-total">{total} Assets</span>
        <span className="grid-spacer" />
        <button type="button" disabled={items.length === 0} onClick={exportPageCSV}>
          {t("common.export_csv_page")}
        </button>
        <button type="button" disabled={selected.size === 0 || batchBusy} onClick={() => void batchDelete()}>
          {batchBusy ? batchProgress ?? t("common.delete_busy") : t("common.delete_count", { count: selected.size })}
        </button>
      </div>
      <table className="grid-table">
        <thead>
          <tr>
            <th>
              <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t("common.select_all")} />
            </th>
            <th />
            <th>
              <button type="button" onClick={() => toggleSort("filename")}>
                {t("common.name")} {sortIndicator("filename")}
              </button>
            </th>
            <th>{t("common.type")}</th>
            <th>
              <button type="button" onClick={() => toggleSort("size")}>
                {t("assets.size")} {sortIndicator("size")}
              </button>
            </th>
            <th>
              <button type="button" onClick={() => toggleSort("updated")}>
                {t("common.modified")} {sortIndicator("updated")}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((asset) => (
            <tr
              key={asset.id}
              className={selected.has(asset.id) ? "grid-row-selected" : ""}
              onClick={() => openTab({ kind: "asset", title: asset.path || asset.filename, ref: asset.id })}
            >
              <td onClick={(event) => event.stopPropagation()}>
                <input type="checkbox" checked={selected.has(asset.id)} onChange={() => toggleRow(asset.id)} aria-label={t("assets.select_row", { filename: asset.filename })} />
              </td>
              <td className="grid-thumb">
                {asset.type === "folder" ? (
                  <FolderPreview folderID={asset.id} label={asset.filename} videoPosterConfig={videoPosterConfig} />
                ) : asset.type === "video" && videoPosterConfig ? (
                  <VideoAssetThumb assetID={asset.id} configName={videoPosterConfig} label={asset.filename} />
                ) : (
                  <AssetThumb src={thumbnailURL(asset)} icon={asset.type === "video" ? "movie" : asset.type === "document" ? "description" : "image"} label={asset.filename} />
                )}
              </td>
              <td>{asset.filename}</td>
              <td>{asset.type}</td>
              <td>{formatSize(asset.size_bytes)}</td>
              <td>{new Date(asset.updated_at).toLocaleString()}</td>
            </tr>
          ))}
          {items.length === 0 && !error && (
            <tr>
              <td colSpan={6} className="grid-empty">
                {t("assets.none_found")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="grid-pagination">
        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <Icon name="keyboard_arrow_left" aria-hidden /> {t("common.back")}
        </button>
        <span>
          {t("common.page")} {page} / {pages}
        </span>
        <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
          {t("common.next")} <Icon name="keyboard_arrow_right" aria-hidden />
        </button>
      </div>
    </div>
  );
}
