// createMediaZone builds the one ReferenceCMS-style media drop zone of
// the iframe editor (pale dashed panel, icon over one centered
// line of text). Every media branch (image fallback, video, pdf,
// snippet, renderlet, embed) uses it so the zone DOM and styling
// stay identical everywhere — adjust the look in the injected
// editor stylesheet (.tonkago-media-dropzone), not per branch.
export function createMediaZone(doc: Document, icon: string, text: string, ariaLabel?: string): HTMLDivElement {
  const zone = doc.createElement("div");
  zone.className = "tonkago-media-dropzone tonkago-image-placeholder";
  zone.setAttribute("role", "img");
  zone.setAttribute("aria-label", ariaLabel ?? text);
  const iconSpan = doc.createElement("span");
  iconSpan.className = "tonkago-media-icon";
  iconSpan.setAttribute("aria-hidden", "true");
  iconSpan.textContent = icon;
  const caption = doc.createElement("span");
  caption.textContent = text;
  zone.append(iconSpan, caption);
  return zone;
}
