// Native non-passive listeners allow vertical wheels to move a tab strip
// without also scrolling the page. Leave browser zoom and touch gestures alone.
export function bindStripWheel(strip: HTMLElement | null) {
  if (!strip) return;
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.defaultPrevented || strip.scrollWidth <= strip.clientWidth) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? strip.clientWidth : 1;
    strip.scrollLeft += delta * unit;
  };
  strip.addEventListener("wheel", onWheel, { passive: false });
  return () => strip.removeEventListener("wheel", onWheel);
}
