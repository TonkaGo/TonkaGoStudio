// sanitizePropertyKey mirrors the server normalization (service
// sanitizePropertyKey) so the studio writes code-clean keys
// directly: lowercase ASCII letters, digits and underscores,
// umlauts transliterated, every other run collapsed to one
// underscore, leading digits prefixed. Keys stay template-readable.
export function sanitizePropertyKey(raw: string): string {
  let out = "";
  let lastUnderscore = true;
  const push = (text: string) => {
    out += text;
    lastUnderscore = false;
  };
  const separator = () => {
    if (!lastUnderscore) {
      out += "_";
      lastUnderscore = true;
    }
  };
  for (const ch of raw) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch >= "a" && ch <= "z" || ch >= "0" && ch <= "9") {
      push(ch);
    } else if (ch >= "A" && ch <= "Z") {
      push(ch.toLowerCase());
    } else if (ch === "ä" || ch === "Ä") {
      push("ae");
    } else if (ch === "ö" || ch === "Ö") {
      push("oe");
    } else if (ch === "ü" || ch === "Ü") {
      push("ue");
    } else if (ch === "ß") {
      push("ss");
    } else if (code >= 0xc0 && code <= 0xff && code !== 0xd7 && code !== 0xf7) {
      const base = ch.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (/^[a-z]$/.test(base)) {
        push(base);
      } else {
        separator();
      }
    } else {
      separator();
    }
  }
  let key = out.replace(/^_+|_+$/g, "");
  if (key !== "" && key[0] >= "0" && key[0] <= "9") {
    key = `key_${key}`;
  }
  return key.length > 255 ? key.slice(0, 255) : key;
}
