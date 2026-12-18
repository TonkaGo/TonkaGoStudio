// Width of the settings sidebar: one value for every sidebar of the
// studio, kept per browser. It lives in a CSS variable on the root
// element, so all open tabs follow a change at once.

const KEY = "tonkago.sidebar-width";
const VARIABLE = "--studio-sidebar-width";

export const SIDEBAR_MIN = 272;
export const SIDEBAR_DEFAULT = 336;

// The content next to the sidebar always keeps some room.
export function sidebarMax(): number {
  return Math.max(SIDEBAR_MIN, Math.min(1100, Math.round(window.innerWidth * 0.65)));
}

export function clampSidebarWidth(width: number, max = sidebarMax()): number {
  return Math.round(Math.min(max, Math.max(SIDEBAR_MIN, width)));
}

export function storedSidebarWidth(): number {
  try {
    const value = Number(window.localStorage.getItem(KEY));
    return Number.isFinite(value) && value > 0 ? clampSidebarWidth(value) : SIDEBAR_DEFAULT;
  } catch {
    return SIDEBAR_DEFAULT; // storage blocked: the default is fine
  }
}

export function showSidebarWidth(width: number): void {
  document.documentElement.style.setProperty(VARIABLE, `${width}px`);
}

export function storeSidebarWidth(width: number): void {
  showSidebarWidth(width);
  try {
    window.localStorage.setItem(KEY, String(width));
  } catch {
    // Not persisted; the width still applies until the next reload.
  }
}
