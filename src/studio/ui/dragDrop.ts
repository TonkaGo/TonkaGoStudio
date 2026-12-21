import type { DragEvent as ReactDragEvent } from "react";

// Insertion slots are measured before removing the source brick.
export function dropSlot(rects: Pick<DOMRect, "top" | "height">[], y: number) {
  const index = rects.findIndex((rect) => y < rect.top + rect.height / 2);
  return index < 0 ? rects.length : index;
}

export function edgeSpeed(y: number, height: number) {
  const zone = Math.min(76, height / 4);
  if (zone <= 0) return 0;
  const distance = Math.min(y, height - y);
  if (distance >= zone) return 0;
  return (y < height / 2 ? -1 : 1) * Math.ceil(16 * (1 - Math.max(distance, 0) / zone));
}

export type DropPosition = "before" | "after" | "into" | "invalid";

export function rowPosition(rect: Pick<DOMRect, "top" | "height">, y: number, allowInto = false) {
  const ratio = (y - rect.top) / Math.max(1, rect.height);
  if (allowInto && ratio >= 0.35 && ratio <= 0.65) return "into";
  return ratio < 0.5 ? "before" : "after";
}

// Convert the visible insertion line to the index after removing the source.
export function reorderIndex(from: number, target: number, after: boolean) {
  const slot = target + Number(after);
  return slot > from ? slot - 1 : slot;
}

export function showLinkDrop(event: ReactDragEvent<HTMLElement>) {
  const types = event.dataTransfer.types;
  if (!isElementDrag(types)) return;
  const allowed = types.includes("text/tonkago-document") || types.includes("text/tonkago-asset");
  showDrop(event, allowed ? "into" : "invalid");
}

export function isElementDrag(types: readonly string[]) {
  return types.some(type => /^text\/tonkago-(asset|object|document)$/.test(type));
}

let marked: HTMLElement | undefined;

export function clearDropMark() {
  if (marked) delete marked.dataset.studioDrop;
  marked = undefined;
}

export function markDrop(target: HTMLElement, position: DropPosition) {
  if (marked !== target) clearDropMark();
  marked = target;
  if (target.dataset.studioDrop !== position) target.dataset.studioDrop = position;
}

export function showDrop(event: ReactDragEvent<HTMLElement>, position: DropPosition, effect: "copy" | "move" = "copy", target = event.currentTarget) {
  event.stopPropagation();
  event.preventDefault();
  event.dataTransfer.dropEffect = position === "invalid" ? "none" : effect;
  markDrop(target, position);
}

// Scroll only inside the nearest overflowing Studio pane. The preview
// document owns its own animation and uses the same edge speed curve.
export function bindDragFeedback(doc: Document) {
  const win = doc.defaultView!;
  let frame = 0;
  let last = 0;
  let pane: HTMLElement | null = null;
  let y = 0;
  let direction = 0;
  const stop = () => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    pane = null;
    direction = 0;
    clearDropMark();
  };
  const speedAt = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const top = Math.max(0, rect.top);
    return edgeSpeed(y - top, Math.min(rect.bottom, win.innerHeight) - top);
  };
  const tick = () => {
    frame = 0;
    if (!pane?.isConnected || Date.now() - last > 850) return;
    const speed = speedAt(pane);
    if (!speed) return;
    const before = pane.scrollTop;
    pane.scrollTop += speed;
    if (pane.scrollTop !== before) frame = win.requestAnimationFrame(tick);
  };
  const over = (event: DragEvent) => {
    const types = event.dataTransfer?.types ?? [];
    if (!types.some(type => type.startsWith("text/tonkago-") || type === "application/x-tonkago-layout" || type === "Files")) return;
    if (marked && !marked.contains(event.target as Node)) clearDropMark();
    let node = event.target instanceof HTMLElement ? event.target : null;
    while (node && node !== doc.body) {
      if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(win.getComputedStyle(node).overflowY)) break;
      node = node.parentElement;
    }
    pane = node === doc.body ? null : node;
    y = event.clientY;
    last = Date.now();
    const next = pane ? Math.sign(speedAt(pane)) : 0;
    if (next !== direction) {
      win.cancelAnimationFrame(frame);
      frame = 0;
      direction = next;
    }
    if (next && !frame) tick();
  };
  const leave = (event: DragEvent) => {
    if (!event.relatedTarget) stop();
    else if (marked && !marked.contains(event.relatedTarget as Node)) clearDropMark();
  };
  doc.addEventListener("dragover", over, true);
  doc.addEventListener("dragleave", leave, true);
  doc.addEventListener("drop", stop, true);
  doc.addEventListener("dragend", stop, true);
  return () => {
    stop();
    doc.removeEventListener("dragover", over, true);
    doc.removeEventListener("dragleave", leave, true);
    doc.removeEventListener("drop", stop, true);
    doc.removeEventListener("dragend", stop, true);
  };
}
