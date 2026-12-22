// Dark mode of the Studio: a choice per user and browser. The avatar menu
// and the profile page share one store, so both always show the same state.
import { useLayoutEffect } from "react";
import { create } from "zustand";

const themeKey = (userId: number) => `tonkago.studio.dark.${userId}`;

function storedTheme(userId: number): boolean {
  try { return localStorage.getItem(themeKey(userId)) === "1"; }
  catch { return false; }
}

interface StudioThemeState {
  /** Choices of this session; without one the stored choice applies. */
  dark: Record<number, boolean>;
  setDark: (userId: number, dark: boolean) => void;
}

export const useStudioThemeStore = create<StudioThemeState>((set) => ({
  dark: {},
  setDark: (userId, dark) => {
    set((state) => ({ dark: { ...state.dark, [userId]: dark } }));
    try {
      if (dark) localStorage.setItem(themeKey(userId), "1");
      else localStorage.removeItem(themeKey(userId));
    } catch { /* Keep the choice for this session when storage is blocked. */ }
  },
}));

/** The choice of a user with its setter. */
export function useStudioTheme(userId: number): { dark: boolean; setDark: (dark: boolean) => void } {
  const dark = useStudioThemeStore((state) => state.dark[userId]) ?? storedTheme(userId);
  return { dark, setDark: (next) => useStudioThemeStore.getState().setDark(userId, next) };
}

/** Puts the choice on the page. Mounted once, by the avatar menu. */
export function useApplyStudioTheme(userId: number) {
  const { dark } = useStudioTheme(userId);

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
    return () => {
      document.removeEventListener("load", onLoad, true);
      root.removeAttribute("data-studio-dark");
    };
  }, [dark]);

  // A change in another browser tab applies here, too.
  useLayoutEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== themeKey(userId) && event.key !== null) return;
      useStudioThemeStore.setState((state) => ({ dark: { ...state.dark, [userId]: event.newValue === "1" } }));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [userId]);
}
