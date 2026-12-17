// FlagIcon: the one flag-crest renderer of the studio (self-hosted
// SVG flags from lipis/flag-icons 4x3, MIT — sources in
// public/flags/, licence alongside). Replaces the regional-indicator
// emoji whose rendering varies by platform (missing glyphs show as
// letter boxes). Unknown codes render the upper-case code as text
// so nothing silently vanishes. Used by CountryPicker,
// LanguagePicker and everywhere a language or country is shown with
// its crest.
//
// Flags live in public/flags/ and are referenced by URL, so only
// the images actually displayed are downloaded (lazy <img>) instead
// of bundling all 278 SVGs into the JS. The studio base is
// /admin/ (vite.config.ts), hence the URL prefix.
function flagSrc(code: string): string {
  return `${import.meta.env.BASE_URL}flags/${code.toLowerCase()}.svg`;
}

export function FlagIcon({ code, size = 18 }: { code: string; size?: number }) {
  const upper = (code || "").toUpperCase();
  // lipis/flag-icons codes: 2-letter ISO ("CH"), organisations
  // ("EU", "UN") and hyphenated subdivisions ("GB-ENG", "PT-20",
  // "SH-AC") — up to 7 chars ("GB-ENG"). Anything longer or with
  // other characters can never resolve to an asset.
  if (upper.length < 2 || upper.length > 7 || !/^[A-Z0-9-]+$/.test(upper)) {
    return <span className="flag-icon-fallback" aria-hidden>{upper || "?"}</span>;
  }
  const src = flagSrc(upper);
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

/**
 * Region part of a language code (de_CH → CH, de → DE via caller).
 * Bare "en" has no region and no EN flag asset; English without a
 * region shows the United Kingdom crest (GB), e.g. en → GB while
 * en_US keeps US.
 */
const LANGUAGE_COUNTRY: Record<string, string> = {
  zh: "CN", ja: "JP", ko: "KR", el: "GR", cs: "CZ", da: "DK", sv: "SE",
  nb: "NO", nn: "NO", hi: "IN", bn: "BD", ur: "PK", fa: "IR", he: "IL",
  uk: "UA", ar: "SA", ms: "MY", tl: "PH", fil: "PH", be: "BY", bs: "BA",
  sr: "RS", sl: "SI", sq: "AL", kk: "KZ", ky: "KG", ka: "GE", hy: "AM",
  et: "EE", am: "ET", eu: "ES", ca: "ES", gl: "ES", cy: "GB", ga: "IE",
  gd: "GB", vi: "VN", pa: "IN", gu: "IN", kn: "IN", ml: "IN", mr: "IN",
  te: "IN", ta: "IN", ne: "NP", si: "LK", mi: "NZ", kl: "GL", sw: "KE",
  ha: "NG", ig: "NG", yo: "NG", jv: "ID", su: "ID", tg: "TJ", tk: "TM",
  tt: "RU", ba: "RU",
  af: "ZA", ak: "GH", as: "IN", ch: "GU", dv: "MV", gn: "PY", nd: "ZW",
  nr: "ZA", om: "ET", or: "IN", ps: "AF", rm: "CH", sg: "CF",
  sn: "ZW", ss: "SZ", st: "LS", ti: "ET", tn: "BW", ts: "ZA", ty: "PF",
  tw: "GH", ug: "CN", ve: "ZA", wo: "SN", xh: "ZA", yi: "IL", za: "CN",
  zu: "ZA", lg: "UG", ln: "CD", lo: "LA", rn: "BI",
};

export function languageRegionCode(code: string): string {
  const parts = code.split(/[_-]/).filter(Boolean);
  if (parts.length > 1) {
    return parts[1].toUpperCase();
  }
  const language = (parts[0] ?? "").toLowerCase();
  if (language === "en") {
    return "GB";
  }
  // Own properties only: "constructor" or "__proto__" must not resolve
  // to Object.prototype members.
  const country = Object.prototype.hasOwnProperty.call(LANGUAGE_COUNTRY, language)
    ? LANGUAGE_COUNTRY[language]
    : language;
  return country.toUpperCase();
}
