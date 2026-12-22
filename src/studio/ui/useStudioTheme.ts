import { useLayoutEffect, useState } from "react";

// ProfileMenu is keyed by user ID so changing accounts resets the local state.
export function useStudioTheme(userId: number) {
  const themeKey = `tonkago.studio.dark.${userId}`;
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem(themeKey) === "1"; }
    catch { return false; }
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-studio-dark", dark);
    // Only same-origin bundle pages share Studio styling, never content previews.
    const applyFrame = (target: EventTarget | null) => {
      if (!(target instanceof HTMLIFrameElement)) return;
      const doc = target.contentDocument;
      if (doc?.location.pathname.startsWith("/admin/plugins/")) {
        doc.documentElement.toggleAttribute("data-studio-dark", dark);
      }
    };
    const onLoad = (event: Event) => applyFrame(event.target);
    document.addEventListener("load", onLoad, true);
    document.querySelectorAll("iframe").forEach(applyFrame);
    const sync = (event: StorageEvent) => {
      if (event.key === themeKey || event.key === null) setDark(event.newValue === "1");
    };
    window.addEventListener("storage", sync);
    return () => {
      document.removeEventListener("load", onLoad, true);
      root.removeAttribute("data-studio-dark");
      window.removeEventListener("storage", sync);
    };
  }, [dark, themeKey]);

  const toggleTheme = () => {
    setDark(!dark);
    try {
      if (dark) localStorage.removeItem(themeKey);
      else localStorage.setItem(themeKey, "1");
    } catch { /* Keep the choice for this session when storage is blocked. */ }
  };
  return { dark, toggleTheme };
}
