import { useEffect, useState } from "react";

import { AssetErrorPlaceholder } from "./AssetErrorPlaceholder";
import { AssetTypePlaceholder } from "./AssetThumb";

// VideoAssetThumb shows the poster frame of a video asset. The
// first request to the poster endpoint triggers the background
// rendering on the server (404 while queued/rendering); this
// component polls until the poster exists, then shows it. Any
// failure (no config, render error, too many polls) falls back to
// the labelled placeholder.
const MAX_POLLS = 30;
const POLL_MS = 3000;

export function VideoAssetThumb({
  assetID,
  configName,
  label,
}: {
  assetID: number;
  configName: string;
  label: string;
}) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const url = `/admin/api/v1/assets/${assetID}/video-poster/${configName}`;

  useEffect(() => {
    setFailed(false);
    setAttempt(0);
    setLoaded(false);
  }, [assetID, configName]);

  if (failed || attempt >= MAX_POLLS) {
    return <AssetErrorPlaceholder label={label} />;
  }
  // While the poster is still rendering (404s while queued), show
  // the neutral movie placeholder instead of an empty/broken img.
  return (
    <>
      {!loaded && <AssetTypePlaceholder icon="movie" label={label} loading />}
      <img
        src={`${url}?try=${attempt}`}
        alt=""
        style={loaded ? undefined : { visibility: "hidden" }}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (attempt + 1 >= MAX_POLLS) {
            setFailed(true);
          } else {
            window.setTimeout(() => setAttempt((value) => value + 1), POLL_MS);
          }
        }}
      />
    </>
  );
}
