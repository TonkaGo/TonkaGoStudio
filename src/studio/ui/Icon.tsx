// Icon renders one Material Symbols Outlined glyph by ligature name;
// the full font (wght 200, GRAD 0, FILL 0, opsz 24) is bundled, so
// every Material Symbols name renders and no runtime CDN request
// happens (scripts/material-symbols-subset.sh refreshes it).
//
// Names that do not exist in Material Symbols have no ligature glyph:
// the browser then shows the raw text. Map known invented names to a
// real glyph so they degrade to a sensible icon instead.
const ICON_ALIASES: Record<string, string> = {
  push_pin_off: "keep_off",
  spark: "auto_awesome",
  rotate_180: "sync",
};

export function resolveIconName(name: string): string {
  return ICON_ALIASES[name] ?? name;
}

export function Icon({ name, className, "aria-hidden": hidden }: { name: string; className?: string; "aria-hidden"?: boolean }) {
  return <span className={`material-symbol ${className ?? ""}`} aria-hidden={hidden}>{resolveIconName(name)}</span>;
}
