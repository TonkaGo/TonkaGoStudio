// fixedOrigin returns the point in the window from which the inline left and top
// of a fixed element count. A parent with a filter or transform moves it.
export function fixedOrigin(element: HTMLElement | null): { left: number; top: number } {
  if (!element) return { left: 0, top: 0 };
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left - (Number.parseFloat(element.style.left) || 0),
    top: rect.top - (Number.parseFloat(element.style.top) || 0),
  };
}
