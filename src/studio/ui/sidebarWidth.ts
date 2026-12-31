// Widths of the resizable side panels: the settings sidebar (one value for
// every editor) and the element tree. They are kept per browser and live
// in CSS variables on the root element, so all open tabs follow at once.

export class PanelWidth {
  constructor(
    private readonly key: string,
    private readonly variable: string,
    readonly min: number,
    readonly initial: number,
    private readonly limit: number,
    private readonly share: number,
  ) {}

  // The content next to the panel always keeps some room.
  max(): number {
    return Math.max(this.min, Math.min(this.limit, Math.round(window.innerWidth * this.share)));
  }

  clamp(width: number): number {
    return Math.round(Math.min(this.max(), Math.max(this.min, width)));
  }

  stored(): number {
    try {
      const value = Number(window.localStorage.getItem(this.key));
      return Number.isFinite(value) && value > 0 ? this.clamp(value) : this.initial;
    } catch {
      return this.initial; // storage blocked: the default is fine
    }
  }

  show(width: number): void {
    document.documentElement.style.setProperty(this.variable, `${width}px`);
  }

  store(width: number): void {
    this.show(width);
    try {
      window.localStorage.setItem(this.key, String(width));
    } catch {
      // Not persisted; the width still applies until the next reload.
    }
  }
}

export const settingsSidebarWidth = new PanelWidth("tonkago.sidebar-width", "--studio-sidebar-width", 272, 336, 1100, 0.65);
export const treeWidth = new PanelWidth("tonkago.tree-width", "--studio-tree-width", 200, 288, 800, 0.4);

/** On a narrow window the settings sidebar starts closed, the content comes first. */
export const sidebarStartsOpen = () => window.innerWidth > 900;
