// Colour styles of the Studio. A style is a set of --tonkago-color-* values
// for light and dark mode. "tonkago" is the palette of the stylesheet; the
// others are computed from one accent colour, so a company style needs one
// value (TONKAGO_STUDIO_STYLES in the core, docs/styles.md).

export type StyleTokens = Record<string, string>;

export interface StudioStyle {
  key: string;
  name: string;
  /** Main colour; without it the stylesheet applies. */
  accent?: string;
  /** Tint of surfaces and text, by default the hue of the accent. */
  neutral?: string;
  /** Single values that replace the computed ones. */
  light?: StyleTokens;
  dark?: StyleTokens;
}

export interface StudioStylesConfig {
  default?: string;
  hide_builtin?: boolean;
  styles?: StudioStyle[];
}

export const DEFAULT_STYLE = "tonkago";

export const BUILTIN_STYLES: StudioStyle[] = [
  { key: DEFAULT_STYLE, name: "TonkaGo" },
  { key: "espresso", name: "Espresso", accent: "#b86828", neutral: "#8a6a4a" },
  { key: "slate", name: "Slate", accent: "#2f6fbf" },
  { key: "forest", name: "Forest", accent: "#2f7d4f" },
  { key: "berry", name: "Berry", accent: "#a8386b" },
  { key: "graphite", name: "Graphite", accent: "#55606e", neutral: "#6b7078" },
];

type Lch = [lightness: number, chroma: number, hue: number];

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const toGamma = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

function linearRgb(hex: string): [number, number, number] {
  const channel = (start: number) => toLinear(parseInt(hex.slice(start, start + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

// OKLCH: equal lightness looks equally bright in every hue.
function toLch(hex: string): Lch {
  const [r, g, b] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), Math.atan2(bb, a)];
}

function toHex([lightness, chroma, hue]: Lch): string {
  // Less chroma until the colour exists on a screen.
  for (let c = chroma; ; c = Math.max(0, c - 0.004)) {
    const a = c * Math.cos(hue);
    const b = c * Math.sin(hue);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c === 0 || rgb.every((value) => value >= -0.0001 && value <= 1.0001)) {
      return `#${rgb.map((value) => Math.round(toGamma(Math.min(1, Math.max(0, value))) * 255).toString(16).padStart(2, "0")).join("")}`;
    }
  }
}

/** WCAG contrast of two #rrggbb colours. */
export function contrast(first: string, second: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = linearRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Moves the lightness until the colour is readable on the background. */
function readable([lightness, chroma, hue]: Lch, background: string, step: number): Lch {
  let value = lightness;
  while (value > 0 && value < 1 && contrast(toHex([value, chroma, hue]), background) < 4.6) value += step;
  return [Math.min(1, Math.max(0, value)), chroma, hue];
}

function computed(style: StudioStyle, dark: boolean): StyleTokens {
  if (!style.accent) return {};
  const accent = toLch(style.accent);
  const [, neutralChroma, hue] = toLch(style.neutral ?? style.accent);
  // Greys stay grey, strong colours tint the surfaces only a little.
  const tint = Math.min(1, neutralChroma / 0.06);
  const neutral = (lightness: number, chroma: number) => toHex([lightness, chroma * tint, hue]);
  const accentTone = (lightness: number, chroma: number) => toHex([lightness, Math.min(accent[1], chroma), accent[2]]);
  if (dark) {
    const surface = neutral(0.25, 0.028);
    const primary = readable([Math.max(accent[0], 0.79), Math.min(accent[1], 0.12), accent[2]], surface, 0.01);
    return {
      bg: neutral(0.2, 0.022),
      surface,
      "surface-muted": neutral(0.335, 0.036),
      "surface-alt": neutral(0.28, 0.031),
      border: neutral(0.385, 0.036),
      "border-strong": neutral(0.61, 0.045),
      text: neutral(0.955, 0.013),
      "text-muted": neutral(0.8, 0.03),
      primary: toHex(primary),
      "primary-hover": toHex([Math.min(0.95, primary[0] + 0.07), primary[1] * 0.8, primary[2]]),
      "primary-soft": accentTone(0.37, 0.075),
      focus: toHex(primary),
      "surface-inverse": neutral(0.955, 0.013),
      "text-inverse": neutral(0.2, 0.03),
      "on-primary": neutral(0.2, 0.03),
      "row-hover": neutral(0.315, 0.034),
      "row-selected": accentTone(0.37, 0.075),
    };
  }
  const surface = neutral(0.993, 0.004);
  const primary = readable(accent, neutral(0.965, 0.01), -0.01);
  return {
    bg: neutral(0.968, 0.009),
    surface,
    "surface-muted": neutral(0.935, 0.017),
    "surface-alt": neutral(0.98, 0.007),
    border: neutral(0.88, 0.022),
    "border-strong": neutral(0.79, 0.034),
    text: neutral(0.27, 0.028),
    "text-muted": neutral(0.52, 0.03),
    primary: toHex(primary),
    "primary-hover": toHex([Math.max(0.2, primary[0] - 0.09), primary[1], primary[2]]),
    "primary-soft": accentTone(0.94, 0.03),
    focus: toHex([Math.min(0.75, primary[0] + 0.12), primary[1], primary[2]]),
    "surface-inverse": neutral(0.27, 0.028),
    "text-inverse": surface,
    "on-primary": surface,
    "row-hover": neutral(0.972, 0.011),
    "row-selected": accentTone(0.94, 0.03),
  };
}

/** The colours of a style that differ from the stylesheet. */
export function styleTokens(style: StudioStyle, dark: boolean): StyleTokens {
  return { ...computed(style, dark), ...(dark ? style.dark : style.light) };
}

/** Built-in and configured styles; a configured key replaces a built-in one. */
export function availableStyles(config: StudioStylesConfig | null): StudioStyle[] {
  const own = config?.styles ?? [];
  if (config?.hide_builtin && own.length > 0) return own;
  return [...own, ...BUILTIN_STYLES.filter((style) => !own.some((other) => other.key === style.key))];
}

/** The chosen style, otherwise the default of the installation. */
export function resolveStyle(config: StudioStylesConfig | null, key: string | undefined): StudioStyle {
  const styles = availableStyles(config);
  return styles.find((style) => style.key === key)
    ?? styles.find((style) => style.key === config?.default)
    ?? styles.find((style) => style.key === DEFAULT_STYLE)
    ?? styles[0]!;
}

/** Puts mode and colours on a document root. */
export function paintStyle(root: HTMLElement, style: StudioStyle, dark: boolean) {
  root.toggleAttribute("data-studio-dark", dark);
  for (const name of [...root.style]) {
    if (name.startsWith("--tonkago-color-")) root.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(styleTokens(style, dark))) {
    root.style.setProperty(`--tonkago-color-${name}`, value);
  }
}
