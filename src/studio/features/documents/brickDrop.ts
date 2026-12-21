const moveType = "text/tonkago-brick-id";
const addType = "text/tonkago-brick-type";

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

// Install once per preview document. Capture brick drags before nested
// editable controls, leaving asset, text and relation drags untouched.
export function bindBrickDrop(doc: Document, commit: (area: HTMLElement, slot: number, source: string, type: string) => void) {
  const win = doc.defaultView;
  if (!win) return;
  const line = doc.createElement("div");
  line.className = "tonkago-brick-drop-line";
  line.setAttribute("aria-hidden", "true");
  line.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;height:4px;background:#b86828;box-shadow:0 0 0 2px white;border-radius:3px";
  let frame = 0;
  let x = 0;
  let y = 0;
  let last = 0;
  const clear = () => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    line.remove();
  };
  const find = (target: EventTarget | null) => {
    const area = (target as Element | null)?.closest?.<HTMLElement>(".tonkago-area");
    if (area?.dataset.tonkagoPaletteInjected !== "1") return;
    const rects = Array.from(area.querySelectorAll<HTMLElement>(":scope > .tonkago-brick[data-brick-id]"), (node) => node.getBoundingClientRect());
    const slot = dropSlot(rects, y);
    const rect = rects[slot] ?? rects[slot - 1] ?? area.getBoundingClientRect();
    return { area, slot, rect, top: rects[slot]?.top ?? rects[slot - 1]?.bottom ?? rect.top };
  };
  const draw = (target: EventTarget | null) => {
    const point = find(target);
    if (!point) { line.remove(); return; }
    line.style.left = `${point.rect.left}px`;
    line.style.width = `${point.rect.width}px`;
    line.style.top = `${Math.max(0, Math.min(win.innerHeight - 4, point.top - 2))}px`;
    if (!line.isConnected) doc.body.appendChild(line);
  };
  const tick = () => {
    frame = 0;
    if (Date.now() - last > 850 || !win.frameElement?.isConnected) { clear(); return; }
    const speed = edgeSpeed(y, win.innerHeight);
    if (!speed) return;
    win.scrollBy(0, speed);
    draw(doc.elementFromPoint(x, y));
    frame = win.requestAnimationFrame(tick);
  };
  const accepts = (event: DragEvent) => event.dataTransfer?.types.some((type) => type === moveType || type === addType);
  doc.addEventListener("dragover", (event) => {
    if (!accepts(event)) return;
    const previousSpeed = edgeSpeed(y, win.innerHeight);
    x = event.clientX;
    y = event.clientY;
    last = Date.now();
    draw(event.target);
    if (line.isConnected) {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = event.dataTransfer.types.includes(addType) ? "copy" : "move";
    }
    const speed = edgeSpeed(y, win.innerHeight);
    if (Math.sign(previousSpeed) !== Math.sign(speed)) {
      win.cancelAnimationFrame(frame);
      frame = 0;
    }
    if (!frame && speed) tick();
  }, true);
  doc.addEventListener("drop", (event) => {
    clear();
    if (!accepts(event) || !event.dataTransfer) return;
    y = event.clientY;
    const point = find(event.target);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    commit(point.area, point.slot, event.dataTransfer.getData(moveType), event.dataTransfer.getData(addType));
  }, true);
  doc.addEventListener("dragleave", (event) => { if (!event.relatedTarget) clear(); });
  doc.addEventListener("dragend", clear, true);
  win.addEventListener("pagehide", clear);
}
