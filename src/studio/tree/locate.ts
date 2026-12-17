// Locate in tree: one entry point for every "show this element in the
// tree" action (editor header, grids, image menus). It switches the
// sidebar to the matching content section first, then asks the tree to
// expand the ancestors and highlight the node. When the tree is not
// mounted yet (another section was open), the request waits here and
// the tree picks it up on mount — a fixed timeout raced the mount
// before, so locate silently did nothing.

export type LocateKind = "document" | "asset" | "object";

const SECTION: Record<LocateKind, string> = { document: "documents", asset: "assets", object: "objects" };
export const LOCATE_EVENT: Record<LocateKind, string> = {
  document: "tonkago:tree-locate-document",
  asset: "tonkago:locate-asset",
  object: "tonkago:tree-locate-object",
};

const PENDING_TTL_MS = 5000;
let pending: { kind: LocateKind; id: number; at: number } | null = null;

export function locateInTree(kind: LocateKind, id: number): void {
  if (!Number.isSafeInteger(id) || id < 1) return;
  pending = { kind, id, at: Date.now() };
  window.dispatchEvent(new CustomEvent("tonkago:show-section", { detail: { section: SECTION[kind] } }));
  window.dispatchEvent(new CustomEvent(LOCATE_EVENT[kind], { detail: { id } }));
}

// takePendingLocate hands a waiting request to the tree of that kind
// (once); trees call it on mount and when they handle the event.
export function takePendingLocate(kind: LocateKind): number | null {
  if (!pending || pending.kind !== kind) return null;
  const { id, at } = pending;
  pending = null;
  return Date.now() - at <= PENDING_TTL_MS ? id : null;
}
