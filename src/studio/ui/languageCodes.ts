// Curated ISO 639-1 language codes offered when creating a new CMS
// language. Deliberately NOT the full ISO list: deprecated aliases
// (iw/in/ji/jw/mo/sh/tl — successors he/id/yi/jv/ro/fil are kept),
// constructed languages (eo/ia/ie/vo), extinct or liturgical ones
// (ae/cu/la/sa/pi) and regional/minority languages without an
// unambiguous country crest (aa, ab, av, ay, ba, bh, bi, bm, br, ce,
// co, cr, cv, cy, dz, ee, ff, fj, fy, gd, gv, ho, hz, ii, ik, io, iu,
// kg, kj, ks, ku, kv, kw, li, lu, no (macro of nb/nn), nv, ny, oc, oj,
// os, qu, sc, tt) are excluded. Every kept code resolves to a flag
// crest (see LANGUAGE_COUNTRY in FlagIcon.tsx) and a full language
// name — enforced by tests/languagePicker.test.ts. The core accepts
// any lowercase code of 2-10 chars (validateLanguage), so the picker
// can also be typed freely; this list only drives creation choices.
// Already-configured languages are unaffected (they come from the API).
export const LANGUAGE_CODES: readonly string[] = [
  "af", "ak", "am", "ar", "as", "az",
  "be", "bg", "bn", "bo", "bs", "ca",
  "ch", "cs", "da", "de", "dv", "el",
  "en", "es", "et", "fa", "fi", "fo", "fr",
  "ga", "gl", "gn", "gu", "ha", "he", "hi", "hr", "ht", "hu", "hy",
  "id", "ig", "is", "it", "ja", "jv", "ka", "ki", "kl", "km", "kn", "ko", "kr", "ky",
  "kk", "lb", "lg", "ln", "lo", "lt", "lv",
  "mg", "mh", "mi", "mk", "ml", "mn", "mr", "ms", "mt", "my",
  "na", "nb", "nd", "ne", "ng", "nl", "nn", "nr",
  "om", "or", "pa", "pl", "ps", "pt",
  "rm", "rn", "ro", "ru", "rw",
  "sd", "se", "sg", "si", "sk", "sl", "sm", "sn", "so", "sq", "sr",
  "ss", "st", "su", "sv", "sw",
  "ta", "te", "tg", "th", "ti", "tk", "tn", "to", "tr", "ts", "ty",
  "ug", "uk", "ur", "uz",
  "ve", "vi", "wo", "xh", "yi", "yo", "za", "zh", "zu",
];

const languageNames = new Map<string, Intl.DisplayNames>();

/**
 * Endonym (native name) of a language code in the studio UI
 * language when that differs from the English name, else the
 * English name. Falls back to the code itself for unknown input.
 */
export function languageName(code: string, locale: string): string {
  let names = languageNames.get(locale);
  if (!names) {
    names = new Intl.DisplayNames([locale], { type: "language" });
    languageNames.set(locale, names);
  }
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}
