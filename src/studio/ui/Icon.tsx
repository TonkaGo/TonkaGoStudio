// Icon renders one Material Symbols Outlined glyph by ligature name;
// the subsetted font (wght 200, GRAD 0, FILL 0, opsz 24) is bundled, so
// no runtime CDN request happens.
//
// Names that do not exist in Material Symbols (e.g. the invented
// "push_pin_off" or "spark") have no ligature glyph: the browser then
// shows the raw text — including a tell-tale "_off" suffix. Map known
// offenders to a real glyph so a bad bundle manifest degrades to a
// sensible icon instead of visible text.
const ICON_ALIASES: Record<string, string> = {
  push_pin_off: "push_pin",
  spark: "auto_awesome",
  // "rotate_180" has no Material Symbols glyph; the refresh arrow
  // (proven subset glyph) conveys the 180° turn.
  rotate_180: "refresh",
  // "more_horiz" (horizontal ellipsis) is not in the bundled subset
  // font; the vertical variant conveys the same "more" meaning and
  // is already proven in the studio menus.
  more_horiz: "more_vert",
};

export function resolveIconName(name: string): string {
  return ICON_ALIASES[name] ?? name;
}

export function Icon({ name, className, "aria-hidden": hidden }: { name: string; className?: string; "aria-hidden"?: boolean }) {
  return <span className={`material-symbol ${className ?? ""}`} aria-hidden={hidden}>{resolveIconName(name)}</span>;
}
