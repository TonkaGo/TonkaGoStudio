// Icon renders one Material Symbols Outlined glyph by ligature name;
// the subsetted font (wght 200, GRAD 0, FILL 0, opsz 24) is bundled, so
// no runtime CDN request happens.
export function Icon({ name, className, "aria-hidden": hidden }: { name: string; className?: string; "aria-hidden"?: boolean }) {
  return <span className={`material-symbol ${className ?? ""}`} aria-hidden={hidden}>{name}</span>;
}
