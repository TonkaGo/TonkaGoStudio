// Appearance of the Studio: dark mode and colour style, a choice per user and
// browser. The avatar menu and the profile page share one store, so both
// always show the same state.
import { useLayoutEffect } from "react";
import { create } from "zustand";

import { loginOptions } from "../../api/endpoints";
import { paintStyle, resolveStyle, type StudioStyle, type StudioStylesConfig } from "./studioStyles";

const darkKey = (userId: number) => `tonkago.studio.dark.${userId}`;
const styleKey = (userId: number) => `tonkago.studio.style.${userId}`;

interface Appearance {
  dark: boolean;
  /** Key of the chosen style; unset follows the installation. */
  style?: string;
}

function storedAppearance(userId: number): Appearance {
  try {
    return { dark: localStorage.getItem(darkKey(userId)) === "1", style: localStorage.getItem(styleKey(userId)) ?? undefined };
  } catch {
    return { dark: false };
  }
}

interface StudioThemeState {
  /** Choices of this session; without one the stored choice applies. */
  users: Record<number, Appearance>;
  /** Styles of the installation (null until they are loaded). */
  config: StudioStylesConfig | null;
  change: (userId: number, change: Partial<Appearance>) => void;
}

export const useStudioThemeStore = create<StudioThemeState>((set, get) => ({
  users: {},
  config: null,
  change: (userId, change) => {
    const next = { ...(get().users[userId] ?? storedAppearance(userId)), ...change };
    set((state) => ({ users: { ...state.users, [userId]: next } }));
    try {
      if (next.dark) localStorage.setItem(darkKey(userId), "1");
      else localStorage.removeItem(darkKey(userId));
      if (next.style) localStorage.setItem(styleKey(userId), next.style);
      else localStorage.removeItem(styleKey(userId));
    } catch { /* Keep the choice for this session when storage is blocked. */ }
  },
}));

let loading: Promise<void> | null = null;

/** Loads the styles of the installation once. */
export function loadStudioStyles(): Promise<void> {
  loading ??= loginOptions().then(
    (options) => useStudioThemeStore.setState({ config: options.studio_styles ?? {} }),
    () => { loading = null; },
  );
  return loading;
}

/** Applies a changed default of the installation. */
export function reloadStudioStyles(): Promise<void> {
  loading = null;
  return loadStudioStyles();
}

/** The choice of a user with its setters. */
export function useStudioTheme(userId: number): {
  dark: boolean;
  style: StudioStyle;
  setDark: (dark: boolean) => void;
  setStyle: (key: string) => void;
} {
  const config = useStudioThemeStore((state) => state.config);
  const choice = useStudioThemeStore((state) => state.users[userId]) ?? storedAppearance(userId);
  const change = useStudioThemeStore.getState().change;
  return {
    dark: choice.dark,
    style: resolveStyle(config, choice.style),
    setDark: (dark) => change(userId, { dark }),
    setStyle: (style) => change(userId, { style }),
  };
}

/** Puts the choice on the page. Mounted once, by the avatar menu. */
export function useApplyStudioTheme(userId: number) {
  const { dark, style } = useStudioTheme(userId);

  useLayoutEffect(() => { void loadStudioStyles(); }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    paintStyle(root, style, dark);
    // Only same-origin bundle pages share Studio styling, never content previews.
    const applyFrame = (target: EventTarget | null) => {
      if (!(target instanceof HTMLIFrameElement)) return;
      const doc = target.contentDocument;
      if (doc?.location.pathname.startsWith("/admin/plugins/")) paintStyle(doc.documentElement, style, dark);
    };
    const onLoad = (event: Event) => applyFrame(event.target);
    document.addEventListener("load", onLoad, true);
    document.querySelectorAll("iframe").forEach(applyFrame);
    return () => {
      document.removeEventListener("load", onLoad, true);
      paintStyle(root, resolveStyle(useStudioThemeStore.getState().config, undefined), false);
    };
  }, [dark, style]);

  // A change in another browser tab applies here, too.
  useLayoutEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== null && event.key !== darkKey(userId) && event.key !== styleKey(userId)) return;
      useStudioThemeStore.setState((state) => ({ users: { ...state.users, [userId]: storedAppearance(userId) } }));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [userId]);
}

/** The style of the installation on the login page. */
export function useInstallationStyle() {
  const config = useStudioThemeStore((state) => state.config);
  useLayoutEffect(() => { void loadStudioStyles(); }, []);
  useLayoutEffect(() => { if (config) paintStyle(document.documentElement, resolveStyle(config, undefined), false); }, [config]);
}
