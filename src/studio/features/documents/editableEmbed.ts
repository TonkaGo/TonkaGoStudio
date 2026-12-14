export interface EmbedData {
  url: string;
  type: string;
  id: string;
}

export type EmbedURLEditor = (current: string, onOk: (url: string) => void) => void;

// parseEmbedURL recognizes the providers Pimcore's embed editable
// supports (YouTube, Vimeo, Dailymotion) and extracts the video id.
// Anything else returns null (the editor then shows a warning hint
// instead of a preview, like Pimcore's unsupported-embed warning).
export function parseEmbedURL(raw: string): EmbedData | null {
  const url = raw.trim();
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" && segments[0]) {
    return { url, type: "youtube", id: segments[0] };
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    if (parsed.pathname === "/watch") {
      const id = parsed.searchParams.get("v");
      return id ? { url, type: "youtube", id } : null;
    }
    if ((segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") && segments[1]) {
      return { url, type: "youtube", id: segments[1] };
    }
    return null;
  }
  if (host === "vimeo.com") {
    const numeric = [...segments].reverse().find((segment) => /^\d+$/.test(segment));
    return numeric ? { url, type: "vimeo", id: numeric } : null;
  }
  if (host === "player.vimeo.com" && segments[0] === "video" && segments[1]) {
    return { url, type: "vimeo", id: segments[1] };
  }
  if (host === "dailymotion.com" || host === "dai.ly") {
    const id = segments[0] === "video" || segments[0] === "embed" ? segments[2] ?? segments[1] : segments[0];
    return id ? { url, type: "dailymotion", id: id.split("_")[0] } : null;
  }
  return null;
}

export function embedSrc(data: EmbedData): string | null {
  switch (data.type) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(data.id)}`;
    case "vimeo":
      return `https://player.vimeo.com/video/${encodeURIComponent(data.id)}`;
    case "dailymotion":
      return `https://www.dailymotion.com/embed/video/${encodeURIComponent(data.id)}`;
    default:
      return null;
  }
}

function readInitialData(marker: HTMLElement): EmbedData {
  try {
    const raw = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}") as { url?: unknown };
    const url = typeof raw.url === "string" ? raw.url : "";
    if (!url) return { url: "", type: "", id: "" };
    return parseEmbedURL(url) ?? { url, type: "", id: "" };
  } catch {
    return { url: "", type: "", id: "" };
  }
}

// attachEmbedEditable mirrors the Pimcore embed editable: an empty
// drop zone opens the URL dialog; a set URL shows the provider
// preview iframe with a ••• menu (edit URL / clear). Unsupported
// URLs stay stored (like Pimcore) but show a warning hint instead
// of a preview.
export function attachEmbedEditable(
  marker: HTMLElement,
  editURL: EmbedURLEditor,
  onChange: (data: EmbedData) => void,
): { read: () => EmbedData; setURL: (url: string) => void } {
  const doc = marker.ownerDocument;
  let current: EmbedData = readInitialData(marker);

  const zone = doc.createElement("div");
  zone.className = "tonkago-media-dropzone tonkago-image-placeholder";
  zone.setAttribute("role", "img");
  zone.setAttribute("aria-label", "Video-URL hier einfügen");
  const zoneIcon = doc.createElement("span");
  zoneIcon.className = "tonkago-media-icon";
  zoneIcon.setAttribute("aria-hidden", "true");
  zoneIcon.textContent = "movie";
  const zoneCaption = doc.createElement("span");
  zoneCaption.textContent = "Video-URL hier einfügen";
  zone.append(zoneIcon, zoneCaption);

  const preview = doc.createElement("iframe");
  preview.loading = "lazy";
  preview.allowFullscreen = true;
  preview.style.cssText = "width:100%;aspect-ratio:16/9;border:0;display:block";

  const status = doc.createElement("span");
  status.style.cssText = "display:block;margin-top:6px;font-size:12px;color:#6b7280;";

  const menuBtn = doc.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "tonkago-media-menu-btn tonkago-editor-icon-btn";
  const menuGlyph = doc.createElement("span");
  menuGlyph.className = "tonkago-editor-icon";
  menuGlyph.setAttribute("aria-hidden", "true");
  menuGlyph.textContent = "more_vert";
  menuBtn.append(menuGlyph);
  menuBtn.title = "Embed-Optionen";
  menuBtn.setAttribute("aria-label", "Embed-Optionen");

  const menu = doc.createElement("div");
  menu.className = "tonkago-media-menu";
  const editButton = doc.createElement("button");
  editButton.type = "button";
  editButton.append(doc.createTextNode("URL bearbeiten"));
  const clearButton = doc.createElement("button");
  clearButton.type = "button";
  clearButton.append(doc.createTextNode("Leeren"));
  menu.append(editButton, clearButton);

  const sync = () => {
    const src = current.url ? embedSrc(current) : null;
    zone.hidden = !!current.url;
    preview.hidden = !src;
    if (src) preview.src = src;
    status.hidden = !(current.url && !src);
    status.textContent = current.url && !src ? "URL wird nicht unterstützt (YouTube, Vimeo, Dailymotion)" : "";
    clearButton.disabled = !current.url;
    menuBtn.hidden = false;
  };
  const setURL = (url: string) => {
    const trimmed = url.trim();
    current = trimmed ? (parseEmbedURL(trimmed) ?? { url: trimmed, type: "", id: "" }) : { url: "", type: "", id: "" };
    marker.setAttribute("data-tonkago-value", current.url);
    sync();
    onChange({ ...current });
  };
  const openEditor = () => editURL(current.url, (url) => setURL(url));

  zone.addEventListener("click", openEditor);
  editButton.addEventListener("click", () => {
    menu.dataset.open = "false";
    openEditor();
  });
  clearButton.addEventListener("click", () => {
    menu.dataset.open = "false";
    setURL("");
  });
  menuBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
  });

  marker.style.position = "relative";
  marker.style.display = "block";
  marker.replaceChildren(zone, preview, status, menuBtn, menu);
  sync();
  return { read: () => ({ ...current }), setURL };
}
