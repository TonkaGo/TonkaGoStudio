const KINDS = ["success", "warning", "error"];

/**
 * Shows the passing messages of a bundle page as a toast of the Studio. The
 * page writes them into its notice bar (#notice). Without the Studio around
 * it, the bar itself stays visible.
 */
export function forwardNotice(box: HTMLElement, toast: (message: string, kind: string) => Promise<unknown>): void {
  const forward = () => {
    const message = box.textContent?.trim() ?? "";
    if (box.hidden || !message) return;
    box.hidden = true;
    const kind = KINDS.find((name) => box.classList.contains(`is-${name}`)) ?? "info";
    toast(message, kind).catch(() => {
      observer.disconnect();
      box.hidden = false;
    });
  };
  // One call per change of the page, also when it sets text, class and
  // visibility one after the other.
  const observer = new MutationObserver(forward);
  observer.observe(box, { attributes: true, attributeFilter: ["class", "hidden"], childList: true, characterData: true, subtree: true });
  forward();
}
