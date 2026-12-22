// Move only the tab strip. scrollIntoView can also move the editor or iframe.
export function revealSection(item: HTMLElement | null) {
  const strip = item?.parentElement;
  if (!item || !strip || strip.scrollWidth <= strip.clientWidth) return;
  const tab = item.getBoundingClientRect();
  const bounds = strip.getBoundingClientRect();
  if (tab.left < bounds.left || tab.right > bounds.right) {
    strip.scrollLeft += (tab.left + tab.right - bounds.left - bounds.right) / 2;
  }
}
