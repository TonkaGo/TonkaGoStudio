// The page in the editor scrolls like the rest of the Studio. Only the
// scrollbar of the page itself changes: scroll areas inside the page belong to
// its design. The track is filled because the page can be light or dark.
export const editorScrollbarCSS = `
  @media (forced-colors: none) {
    :root { scrollbar-color: var(--tonkago-editor-scroll-thumb) var(--tonkago-editor-scroll-track); }
    :where(body) { scrollbar-color: auto; }
    @media (pointer: fine) { :root { scrollbar-width: thin; } }
  }
`;

/** Copies the current Studio colors to the page and follows later changes. */
export function followStudioScrollbar(page: () => Document | null | undefined): () => void {
  const paint = () => {
    const target = page()?.documentElement.style;
    if (!target) return;
    const colors = getComputedStyle(document.documentElement);
    target.setProperty("--tonkago-editor-scroll-thumb", colors.getPropertyValue("--tonkago-color-text-muted"));
    target.setProperty("--tonkago-editor-scroll-track", colors.getPropertyValue("--tonkago-color-surface"));
  };
  paint();
  const observer = new MutationObserver(paint);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
}
