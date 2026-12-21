// Keep the trigger and its submenu touching while reserving a viewport gutter.
export function positionSubmenu(anchor: Pick<DOMRect, "left" | "right" | "bottom">, width: number, height: number, viewportWidth: number, viewportHeight: number) {
  const flipped = anchor.right + width > viewportWidth - 8 && anchor.left > viewportWidth - anchor.right;
  const x = flipped ? anchor.left - width + 2 : anchor.right - 2;
  return {
    flipped,
    left: Math.max(8, Math.min(x, viewportWidth - width - 8)),
    top: Math.max(8, Math.min(anchor.bottom - height, viewportHeight - height - 8)),
  };
}
