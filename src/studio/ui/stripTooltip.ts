// Shows the name of a section right below its icon while the pointer or the
// keyboard focus is on it. Works for the React strip and, through the frame
// document, for the strips of bundle pages. The strip scrolls and would clip a
// tooltip of its own, so there is one element at the end of the page.
const ITEM = ".document-subnav-item";

export function bindStripTooltip(strip: HTMLElement | null): (() => void) | undefined {
  const doc = strip?.ownerDocument;
  if (!strip || !doc) return undefined;
  let tip: HTMLElement | null = null;

  const hide = () => {
    tip?.remove();
    tip = null;
  };
  const show = (target: EventTarget | null) => {
    const item = (target as Element | null)?.closest?.<HTMLElement>(ITEM);
    const label = item?.querySelector<HTMLElement>(".document-subnav-label");
    const name = item?.getAttribute("aria-label") || label?.textContent?.trim();
    // A visible name needs no tooltip.
    if (!item || !name || (label && label.getClientRects().length > 0)) {
      hide();
      return;
    }
    if (!tip) {
      tip = doc.createElement("span");
      tip.className = "document-subnav-tip";
      tip.setAttribute("aria-hidden", "true"); // the item already has the name
      doc.body.append(tip);
    }
    tip.textContent = name;
    const bounds = item.getBoundingClientRect();
    const width = tip.offsetWidth;
    const room = doc.documentElement.clientWidth;
    tip.style.left = `${Math.max(4, Math.min(bounds.left + (bounds.width - width) / 2, room - width - 4))}px`;
    tip.style.top = `${bounds.bottom + 4}px`;
  };

  const onOver = (event: PointerEvent) => { if (event.pointerType !== "touch") show(event.target); };
  const onFocus = (event: FocusEvent) => {
    if ((event.target as Element).matches(":focus-visible")) show(event.target);
  };
  const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
  const listeners: [string, EventListener][] = [
    ["pointerover", onOver as EventListener], ["pointerleave", hide], ["pointerdown", hide], ["click", hide],
    ["focusin", onFocus as EventListener], ["focusout", hide], ["scroll", hide], ["keydown", onKey as EventListener],
  ];
  listeners.forEach(([name, listener]) => strip.addEventListener(name, listener));
  return () => {
    hide();
    listeners.forEach(([name, listener]) => strip.removeEventListener(name, listener));
  };
}
