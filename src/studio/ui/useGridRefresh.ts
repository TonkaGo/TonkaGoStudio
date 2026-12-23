// Keeps an open grid up to date: a change anywhere (this tab, another tab
// or another user) reloads its rows, like the navigation trees.
import { useEffect, useRef } from "react";

const SETTLE_MS = 300;
const RETRY_MS = 1000;

/** Reloads after changes. Several changes at once cause one reload, and
    while the user edits a cell or `paused` is set the reload waits. */
export function useGridRefresh(reload: () => void, paused = false): void {
  const latest = useRef({ reload, paused });
  latest.current = { reload, paused };
  useEffect(() => {
    let timer: number | undefined;
    const run = () => {
      if (latest.current.paused || document.querySelector(".data-grid .is-editing")) {
        timer = window.setTimeout(run, RETRY_MS);
        return;
      }
      latest.current.reload();
    };
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, SETTLE_MS);
    };
    window.addEventListener("tonkago:tree-changed", changed);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("tonkago:tree-changed", changed);
    };
  }, []);
}
