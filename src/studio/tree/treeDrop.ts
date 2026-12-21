import type { DragEvent } from "react";
import { clearDropMark, isElementDrag, rowPosition, showDrop, type DropPosition } from "../ui/dragDrop";

type Kind = "asset" | "document" | "object";
type RowEvent = DragEvent<HTMLLIElement>;
let source: { kind: Kind; id: number; branch: HTMLElement | null } | null = null;

export function beginTreeDrag(event: DragEvent, kind: Kind, id: number) {
  source = { kind, id, branch: event.currentTarget.closest("li") };
  event.dataTransfer.setData(`text/tonkago-${kind}`, String(id));
  event.dataTransfer.effectAllowed = "copyMove";
}

export function endTreeDrag() {
  source = null;
  clearDropMark();
}

interface Target {
  kind: Kind;
  mode: "folder" | "document" | "sibling" | "invalid";
  accepts?: (id: number) => boolean;
  move: (id: number, side: Exclude<DropPosition, "invalid">) => void;
  upload?: (transfer: DataTransfer) => void;
}

// The visible row defines the bands, even when its branch is expanded.
// Only local tree drags initiate moves. Reference fields still accept copies.
export function treeDrop(target: Target) {
  const row = (event: RowEvent) => event.currentTarget.querySelector<HTMLElement>(":scope > .tree-row") ?? event.currentTarget;
  const position = (event: RowEvent): DropPosition => {
    if (!source?.branch?.isConnected || source.kind !== target.kind || source.branch.contains(event.currentTarget)
      || !event.dataTransfer.types.includes(`text/tonkago-${target.kind}`)
      || target.mode === "invalid" || target.accepts?.(source.id) === false) return "invalid";
    if (target.mode === "folder") return "into";
    return rowPosition(row(event).getBoundingClientRect(), event.clientY, target.mode === "document");
  };
  return {
    onDragOver(event: RowEvent) {
      const types = event.dataTransfer.types;
      if (isElementDrag(types)) showDrop(event, position(event), "move", row(event));
      else if (types.includes("Files")) showDrop(event, target.upload ? "into" : "invalid", "copy", row(event));
    },
    onDrop(event: RowEvent) {
      event.preventDefault();
      event.stopPropagation();
      const transfer = event.dataTransfer;
      if (!isElementDrag(transfer.types)) {
        if (transfer.types.includes("Files")) target.upload?.(transfer);
        return;
      }
      const side = position(event);
      const id = Number(transfer.getData(`text/tonkago-${target.kind}`));
      const local = source?.id === id;
      endTreeDrag();
      if (local && side !== "invalid") target.move(id, side);
    },
  };
}
