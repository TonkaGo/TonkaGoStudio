// ReferenceCMS-style tree paging: the trees slice their lists client-side
// and keep the plain array endpoints. The page size comes from the
// system setting tree.page_size (10-100, default 10).
import { useEffect, useMemo, useState } from "react";

import { apiJson } from "../../api/client";
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";

const DEFAULT_PAGE_SIZE = 10;
import { StudioSearchInput } from "../ui/StudioFormElements";

// pageSizeCache shares the settings read across all tree nodes; a
// settings change (tonkago:settings-changed) invalidates it.
let pageSizeCache: Promise<number> | null = null;

function fetchPageSize(): Promise<number> {
  if (pageSizeCache === null) {
    pageSizeCache = apiJson<{ key: string; value: unknown }[]>("/settings")
      .then((entries) => {
        const entry = entries.find((row) => row.key === "tree.page_size");
        const value = Number(entry?.value);
        return Number.isFinite(value) && value >= 10 && value <= 100 ? Math.floor(value) : DEFAULT_PAGE_SIZE;
      })
      .catch(() => DEFAULT_PAGE_SIZE);
  }
  return pageSizeCache;
}

// useTreePageSize reports the configured page size and follows
// settings changes while mounted.
export function useTreePageSize(): number {
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  useEffect(() => {
    let active = true;
    const apply = (value: number) => {
      if (active) {
        setPageSize(value);
      }
    };
    void fetchPageSize().then(apply);
    const onSettingsChanged = () => {
      pageSizeCache = null;
      void fetchPageSize().then(apply);
    };
    window.addEventListener("tonkago:settings-changed", onSettingsChanged);
    return () => {
      active = false;
      window.removeEventListener("tonkago:settings-changed", onSettingsChanged);
    };
  }, []);
  return pageSize;
}

// usePagedList filters a list by an optional term (matched against the
// label) and slices it to the page size. The page clamps when the list
// shrinks and resets when the filter changes.
export function usePagedList<T>(items: T[], query: string, pageSize: number, label?: (item: T) => string) {
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term === "") {
      return items;
    }
    return label === undefined ? items : items.filter((item) => label(item).toLowerCase().includes(term));
  }, [items, query, label]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const [requested, setRequested] = useState(1);
  const page = Math.min(requested, pages);
  useEffect(() => {
    if (page !== requested) {
      setRequested(page);
    }
  }, [page, requested]);
  useEffect(() => {
    setRequested(1);
  }, [query]);
  const start = (page - 1) * pageSize;
  return {
    visible: filtered.slice(start, start + pageSize),
    page,
    pages,
    setPage: setRequested,
  };
}

// TreePager is the compact ‹ 1 / 3 › row under a paginated tree list;
// it renders nothing while the list fits one page.
export function TreePager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  const t = useT();
  if (pages <= 1) {
    return null;
  }
  return (
    <div className="tree-pager">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("common.back")}>
        <Icon name="keyboard_arrow_left" aria-hidden />
      </button>
      <span>
        {t("common.page")} {page} / {pages}
      </span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("common.next")}>
        <Icon name="keyboard_arrow_right" aria-hidden />
      </button>
    </div>
  );
}

// TreeChildSearch is the small "Suche in <name>" row of an expanded
// node; it filters the node's direct children.
export function TreeChildSearch({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <div className="tree-child-search">
      <StudioSearchInput
        value={value}
        placeholder={t("tree.search_in", { name })}
        aria-label={t("tree.search_in", { name })}
        clearLabel={t("tree.search_in", { name })}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
