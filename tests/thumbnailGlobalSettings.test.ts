import { expect, test } from "bun:test";
import { convertLegacyPipeline, prepareThumbnailConfig, setVariantProcessing, useGlobalThumbnailOptions } from "../src/studio/features/thumbnails/ThumbnailsTab";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "schema.tab": "Tab",
    "thumbnails.title": "Thumbnails",
  },
}));

test("removes variant-specific global settings while retaining processing", () => {
  const variants = [{
    media: "(max-width: 600px)", width: 200, height: 100,
    options: {
      format: "webp", high_resolution: 2, preserve_color: false, downloadable: true,
      mode: "fit", quality: 70, transformations: [{ type: "resize", width: 200, height: 100 }],
    },
  }];
  expect(useGlobalThumbnailOptions(variants)[0].options).toEqual({
    mode: "fit", transformations: [{ type: "resize", width: 200, height: 100 }],
  });
  expect(variants[0].options.format).toBe("webp");
});

test("migrates legacy fallback sizes and preserves explicit variant transformations", () => {
  const config = {
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85, transformations: [],
    responsive: [
      { media: "(max-width: 600px)", width: 400, height: 300, options: { mode: "fit", quality: 70 } },
      { media: "(max-width: 900px)", width: 600, height: 450, options: { transformations: [{ type: "grayscale" }] } },
    ],
  };
  const result = convertLegacyPipeline(config);
  expect(result.pipeline_only).toBe(true);
  expect(result.transformations).toEqual([{ type: "cover", width: 800, height: 600 }]);
  expect(result.responsive?.[0].options?.transformations).toEqual([{ type: "contain", width: 400, height: 300 }]);
  expect(result.responsive?.[1].options?.transformations).toEqual([{ type: "grayscale" }]);
  expect(config.transformations).toEqual([]);
});

test("materializes inherited legacy transformations with the existing scaling rules", () => {
  const result = convertLegacyPipeline({
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85,
    transformations: [{ type: "resize", width: 801, height: 601 }],
    responsive: [{ media: "(max-width: 600px)", width: 400, height: 300 }],
  });
  expect(result.responsive?.[0].options?.transformations).toEqual([{ type: "resize", width: 400, height: 300 }]);
});

test("removes legacy per-variant quality", () => {
  const variants = [{ media: "(max-width: 600px)", width: 100, height: 100, options: { quality: 85 } }];
  expect(useGlobalThumbnailOptions(variants)[0].options).toBeUndefined();
});

test("removes an empty override without changing an inherited variant", () => {
  const variants = [
    { media: "(max-width: 600px)", width: 100, height: 100, options: { preserve_animation: false } },
    { media: "(max-width: 900px)", width: 200, height: 200 },
  ];
  const converted = useGlobalThumbnailOptions(variants);
  expect(converted[0].options).toBeUndefined();
  expect(converted[1]).toEqual(variants[1]);
});

test("prepares legacy settings for editing without modifying the loaded data", () => {
  const config = {
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85, transformations: [],
    responsive: [
      { media: "(max-width: 600px)", width: 400, height: 300, options: { quality: 70 } },
      { media: "(max-width: 900px)", width: 600, height: 450 },
    ],
  };
  const result = prepareThumbnailConfig(config);
  expect(result.pipeline_only).toBe(true);
  expect(result.responsive?.[0].options).toEqual({ transformations: [{ type: "cover", width: 400, height: 300 }] });
  expect(result.responsive?.[1].options?.transformations).toEqual([{ type: "cover", width: 600, height: 450 }]);
  expect(config.responsive[0].options).toEqual({ quality: 70 });
});

test("disabling a prepared legacy variant switches it to standard processing", () => {
  const config = {
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85,
    responsive: [{ media: "(max-width: 600px)", width: 400, height: 300, options: { mode: "fit" } }],
  };
  const prepared = prepareThumbnailConfig(config);
  const result = setVariantProcessing(prepared, 0, false);
  expect(prepared.transformations).toEqual([{ type: "cover", width: 800, height: 600 }]);
  expect(result.responsive?.[0].options).toBeUndefined();
  expect(config.responsive[0].options.mode).toBe("fit");
});

test("preparing pipeline settings preserves existing transformations and inheritance", () => {
  const config = {
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85, pipeline_only: true, transformations: [],
    responsive: [
      { media: "(max-width: 600px)", width: 400, height: 300, options: { quality: 70, transformations: [] } },
      { media: "(max-width: 900px)", width: 600, height: 450, options: { format: "webp" } },
    ],
  };
  const result = prepareThumbnailConfig(config);
  expect(result.transformations).toEqual([]);
  expect(result.responsive?.[0].options).toEqual({ transformations: [] });
  expect(result.responsive?.[1].options).toBeUndefined();
  expect(config.responsive[0].options?.quality).toBe(70);
});

test("new pipeline variants copy standard steps independently and can return to inheritance", () => {
  const config = {
    id: 1, name: "test", group: "", description: "", width: 800, height: 600,
    mode: "focus", format: "png", quality: 85, pipeline_only: true,
    transformations: [{ type: "resize", width: 800, height: 600 }],
    responsive: [{ media: "(max-width: 600px)", width: 400, height: 300 }],
  };
  const enabled = setVariantProcessing(config, 0, true);
  expect(enabled.responsive?.[0].options?.transformations).toEqual(config.transformations);
  expect(enabled.responsive?.[0].options?.transformations?.[0]).not.toBe(config.transformations[0]);
  const disabled = setVariantProcessing({ ...config, ...enabled }, 0, false);
  expect(disabled.responsive?.[0].options).toBeUndefined();
});
