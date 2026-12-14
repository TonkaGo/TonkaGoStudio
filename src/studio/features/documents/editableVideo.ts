export interface VideoEditableState {
  asset_id: string;
}

export type VideoAssetSelector = (select: (assetID: string) => void) => void;

export interface VideoEditableWidget {
  video: HTMLVideoElement;
  selectButton: HTMLButtonElement;
  clearButton: HTMLButtonElement;
  read: () => VideoEditableState;
  setAssetID: (assetID: string) => void;
}

const MAX_ASSET_ID = "9223372036854775807";
const ASSET_ID = /^[1-9]\d*$/;

function isCanonicalAssetID(assetID: string): boolean {
  return ASSET_ID.test(assetID) &&
    (assetID.length < MAX_ASSET_ID.length ||
      (assetID.length === MAX_ASSET_ID.length && assetID <= MAX_ASSET_ID));
}

// The selector callback is supplied by the editor host so this helper stays
// independent of Studio modal and asset-tree implementations.
export function attachVideoEditable(
  marker: HTMLElement,
  selectAsset: VideoAssetSelector,
  onChange: (state: VideoEditableState) => void,
): VideoEditableWidget {
  const doc = marker.ownerDocument;
  const video = doc.createElement("video");
  video.controls = true;
  video.preload = "metadata";
  video.style.maxWidth = "100%";
  video.style.display = "block";

  // ReferenceCMS-style zone: pale dashed panel with icon + one line while
  // empty; the ••• menu (Suche/Leeren) appears once a video is set.
  const zone = doc.createElement("div");
  zone.className = "tonkago-media-dropzone tonkago-image-placeholder";
  zone.setAttribute("role", "img");
  zone.setAttribute("aria-label", "Video hier ablegen");
  const zoneIcon = doc.createElement("span");
  zoneIcon.className = "tonkago-media-icon";
  zoneIcon.setAttribute("aria-hidden", "true");
  zoneIcon.textContent = "movie";
  const zoneCaption = doc.createElement("span");
  zoneCaption.textContent = "Klicken, um ein Video hinzuzufügen";
  zone.append(zoneIcon, zoneCaption);

  const menuBtn = doc.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "tonkago-media-menu-btn tonkago-editor-icon-btn";
  const menuGlyph = doc.createElement("span");
  menuGlyph.className = "tonkago-editor-icon";
  menuGlyph.setAttribute("aria-hidden", "true");
  menuGlyph.textContent = "more_vert";
  menuBtn.append(menuGlyph);
  menuBtn.title = "Videooptionen";
  menuBtn.setAttribute("aria-label", "Videooptionen");

  const menu = doc.createElement("div");
  menu.className = "tonkago-media-menu";
  const selectButton = doc.createElement("button");
  selectButton.type = "button";
  selectButton.textContent = "Suche";
  selectButton.setAttribute("aria-label", "Video auswählen");

  const clearButton = doc.createElement("button");
  clearButton.type = "button";
  clearButton.textContent = "Leeren";
  clearButton.setAttribute("aria-label", "Video entfernen");
  menu.append(selectButton, clearButton);

  const currentID = (): string => {
    const assetID = marker.getAttribute("data-tonkago-value") ?? "";
    return assetID === "" || isCanonicalAssetID(assetID) ? assetID : "";
  };
  const updatePreview = (assetID: string): void => {
    if (assetID === "") {
      video.removeAttribute("src");
      video.removeAttribute("poster");
      video.load();
      return;
    }
    if (!isCanonicalAssetID(assetID)) return;
    video.src = `/admin/api/v1/assets/${encodeURIComponent(assetID)}/content`;
    // Poster frame like ReferenceCMS's editmode video preview: the
    // rendered poster (seeded "poster" config) shows instantly
    // while the file itself streams; a 404 while queued is harmless.
    video.poster = `/admin/api/v1/assets/${encodeURIComponent(assetID)}/video-poster/poster`;
  };
  const syncZone = (assetID: string): void => {
    const empty = assetID === "";
    zone.hidden = !empty;
    video.hidden = empty;
    // Inline display would override the hidden attribute (empty
    // player showing through); toggle it explicitly like ReferenceCMS,
    // which renders no player at all while empty.
    video.style.display = empty ? "none" : "block";
    menuBtn.hidden = false;
    clearButton.disabled = empty;
  };
  const setAssetID = (assetID: string): void => {
    if (assetID !== "" && !isCanonicalAssetID(assetID)) return;
    marker.setAttribute("data-tonkago-value", assetID);
    updatePreview(assetID);
    syncZone(assetID);
    onChange({ asset_id: assetID });
  };
  const read = (): VideoEditableState => ({ asset_id: currentID() });

  updatePreview(currentID());
  syncZone(currentID());
  const openSelector = (): void => {
    selectAsset((assetID) => setAssetID(assetID));
  };
  zone.addEventListener("click", openSelector);
  marker.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("text/tonkago-asset")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    marker.style.outline = "2px dashed #4a7c8f";
  });
  marker.addEventListener("dragleave", () => {
    marker.style.outline = "";
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.style.outline = "";
    const id = Number(event.dataTransfer?.getData("text/tonkago-asset"));
    if (!Number.isSafeInteger(id) || id < 1) return;
    const mime = event.dataTransfer?.getData("text/tonkago-asset-mime") ?? "";
    if (mime && !mime.startsWith("video/")) return;
    setAssetID(String(id));
  });
  selectButton.addEventListener("click", () => {
    menu.dataset.open = "false";
    openSelector();
  });
  clearButton.addEventListener("click", () => {
    menu.dataset.open = "false";
    setAssetID("");
  });
  menuBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    menu.dataset.open = menu.dataset.open === "true" ? "false" : "true";
  });
  marker.style.position = "relative";
  marker.style.display = "block";
  marker.replaceChildren(video, zone, menuBtn, menu);
  return { video, selectButton, clearButton, read, setAssetID };
}
