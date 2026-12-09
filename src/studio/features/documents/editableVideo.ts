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

  const selectButton = doc.createElement("button");
  selectButton.type = "button";
  selectButton.textContent = "Video auswählen";
  selectButton.setAttribute("aria-label", "Video auswählen");

  const clearButton = doc.createElement("button");
  clearButton.type = "button";
  clearButton.textContent = "Leeren";
  clearButton.setAttribute("aria-label", "Video entfernen");

  const currentID = (): string => {
    const assetID = marker.getAttribute("data-tonkago-value") ?? "";
    return assetID === "" || isCanonicalAssetID(assetID) ? assetID : "";
  };
  const updatePreview = (assetID: string): void => {
    if (assetID === "") {
      video.removeAttribute("src");
      video.load();
      return;
    }
    if (!isCanonicalAssetID(assetID)) return;
    video.src = `/asset/${encodeURIComponent(assetID)}`;
  };
  const setAssetID = (assetID: string): void => {
    if (assetID !== "" && !isCanonicalAssetID(assetID)) return;
    marker.setAttribute("data-tonkago-value", assetID);
    updatePreview(assetID);
    onChange({ asset_id: assetID });
  };
  const read = (): VideoEditableState => ({ asset_id: currentID() });

  updatePreview(currentID());
  selectButton.addEventListener("click", () => {
    selectAsset((assetID) => setAssetID(assetID));
  });
  clearButton.addEventListener("click", () => setAssetID(""));
  marker.replaceChildren(video, selectButton, clearButton);
  return { video, selectButton, clearButton, read, setAssetID };
}
