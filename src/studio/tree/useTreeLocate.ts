import { useEffect, useRef } from "react";

// Expanding a branch triggers its normal child loader. Select the page
// only once the child exists in the same ordering the pager renders.
export function useLocateBranch(
  childId: number | undefined, items: readonly { id: number }[] | null,
  pageSize: number, query: string, expand: (open: boolean) => void,
  filter: (query: string) => void, setPage: (page: number) => void,
) {
  const index = childId == null ? -1 : items?.findIndex(item => item.id === childId) ?? -1;
  useEffect(() => {
    if (childId == null) return;
    expand(true);
    if (query) filter("");
    else if (index >= 0) setPage(Math.floor(index / pageSize) + 1);
  }, [childId, index, pageSize, query, expand, filter, setPage]);
}

export function useLocateTarget(active: boolean, request: unknown, handled?: () => void) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!active) return;
    const row = ref.current?.querySelector(":scope > .tree-row") ?? ref.current;
    row?.scrollIntoView({ block: "center", behavior: "instant" });
    const timer = window.setTimeout(() => handled?.(), 1600);
    return () => window.clearTimeout(timer);
  }, [active, request, handled]);
  return ref;
}
