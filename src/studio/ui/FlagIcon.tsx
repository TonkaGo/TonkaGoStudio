// FlagIcon: the one flag-crest renderer of the studio (self-hosted
// SVG flags from lipis/flag-icons, MIT — see scripts/fetch-flags.sh).
// Replaces the regional-indicator emoji whose rendering varies by
// platform (missing glyphs show as letter boxes). Unknown codes
// render the upper-case code as text so nothing silently vanishes.
// Used by CountryPicker, LanguagePicker and everywhere a language
// or country is shown with its crest.
//
// Vite replaces the literal import.meta.glob call at build time
// (all 249 flags become hashed assets, lazy URL map). Under bun
// test (no glob) the call is guarded and degrades to the code
// fallback instead of throwing at module load.
let flagModules: Record<string, string> = {};
try {
  if (typeof (import.meta as unknown as { glob?: unknown }).glob === "function") {
    flagModules = import.meta.glob<string>("./flags/*.svg", {
      eager: true,
      query: "?url",
      import: "default",
    });
  }
} catch {
  flagModules = {};
}

function flagSrc(code: string): string | undefined {
  const lower = code.toLowerCase();
  return flagModules[`./flags/${lower}.svg`];
}

export function FlagIcon({ code, size = 18 }: { code: string; size?: number }) {
  const upper = (code || "").toUpperCase();
  const src = upper.length === 2 ? flagSrc(upper) : undefined;
  if (!src) {
    return <span className="flag-icon-fallback" aria-hidden>{upper || "?"}</span>;
  }
  return (
    <img
      className="flag-icon"
      src={src}
      alt=""
      aria-hidden
      width={size}
      height={Math.round(size * 0.75)}
      loading="lazy"
      draggable={false}
      onError={(event) => {
        const img = event.currentTarget;
        img.style.display = "none";
        const fallback = document.createElement("span");
        fallback.className = "flag-icon-fallback";
        fallback.setAttribute("aria-hidden", "true");
        fallback.textContent = upper;
        img.replaceWith(fallback);
      }}
    />
  );
}

/** Region part of a language code (de_CH → CH, de → DE via caller). */
export function languageRegionCode(code: string): string {
  const parts = code.split(/[_-]/);
  const region = (parts[1] ?? parts[0] ?? "").toUpperCase();
  return region;
}
