import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AssetThumb } from "../src/studio/ui/AssetThumb";
import { AssetErrorPlaceholder } from "../src/studio/ui/AssetErrorPlaceholder";
import { VideoAssetThumb } from "../src/studio/ui/VideoAssetThumb";

// Missing/corrupt asset files must surface as an error placeholder
// (error icon + danger styling + filename), never as a broken <img>
// or a neutral type tile that hides the failure.
test("AssetErrorPlaceholder shows the error icon and the filename", () => {
  const html = renderToStaticMarkup(<AssetErrorPlaceholder label="gone.jpg" />);
  expect(html).toContain("asset-thumb-placeholder-error");
  expect(html).toContain(">error<");
  expect(html).toContain("gone.jpg");
});

test("AssetErrorPlaceholder large variant fills the preview stage", () => {
  const html = renderToStaticMarkup(<AssetErrorPlaceholder label="gone.jpg" large />);
  expect(html).toContain("asset-thumb-placeholder-large");
});

test("AssetThumb without src shows the neutral type placeholder, not the error one", () => {
  const html = renderToStaticMarkup(<AssetThumb src={null} icon="description" label="doc.pdf" />);
  expect(html).toContain("asset-thumb-placeholder");
  expect(html).toContain(">description<");
  expect(html).toContain("doc.pdf");
  expect(html).not.toContain("asset-thumb-placeholder-error");
});

test("AssetThumb with src shows the loading placeholder until the image arrives", () => {
  const html = renderToStaticMarkup(<AssetThumb src="/thumb/1" icon="image" label="a.jpg" />);
  expect(html).toContain('src="/thumb/1"');
  expect(html).toContain("asset-thumb-placeholder-loading");
  expect(html).toContain(">image<");
  expect(html).not.toContain("asset-thumb-placeholder-error");
  // The pending image must stay loadable: visibility-hidden (still
  // fetched) and eager — display:none + loading=lazy would never
  // fire onLoad and leave the placeholder up forever.
  expect(html).toContain("visibility:hidden");
  expect(html).not.toContain('loading="lazy"');
});

test("VideoAssetThumb shows the loading placeholder while the poster renders", () => {
  const html = renderToStaticMarkup(<VideoAssetThumb assetID={7} configName="poster" label="clip.mp4" />);
  expect(html).toContain("/assets/7/video-poster/poster");
  expect(html).toContain("asset-thumb-placeholder-loading");
  expect(html).toContain(">movie<");
  expect(html).not.toContain("asset-thumb-placeholder-error");
  expect(html).toContain("visibility:hidden");
  expect(html).not.toContain('loading="lazy"');
});
