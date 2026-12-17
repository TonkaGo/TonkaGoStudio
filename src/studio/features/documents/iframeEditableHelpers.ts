// Pure iframe-editor helpers extracted from IframeLayoutEditor:
// asset metadata text, drag detection and internal-target
// parsing. No DOM mounting — unit-tested.

import { parseRef } from "../../linkRefs";

/** Structural subset of the asset metadata the helpers read. */
type AssetMetadataLike = { alt?: unknown; title?: unknown } | null | undefined;

export function assetAltText(metadata: AssetMetadataLike, languages: string[]): string {
  const raw = metadata?.alt;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const alternatives = raw as Record<string, unknown>;
  for (const candidate of languages) {
    const value = alternatives[candidate];
    if (typeof value === "string" && value.trim()) return value;
  }
  if (languages.length > 0) return "";
  const fallback = Object.entries(alternatives)
    .sort(([left], [right]) => left.localeCompare(right))
    .find(([, value]) => typeof value === "string" && value.trim());
  return typeof fallback?.[1] === "string" ? fallback[1] : "";
}

// assetTitleText resolves the localized title like the server render:
// language chain first, then the value for every language ("" key or a
// legacy plain string), without a chain the first filled code.
export function assetTitleText(metadata: AssetMetadataLike, languages: string[] = []): string {
  const raw = metadata?.title;
  if (typeof raw === "string") return raw;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const titles = raw as Record<string, unknown>;
  for (const candidate of languages) {
    const value = titles[candidate];
    if (typeof value === "string" && value.trim()) return value;
  }
  const neutral = titles[""];
  if (typeof neutral === "string" && neutral.trim()) return neutral;
  if (languages.length > 0) return "";
  const fallback = Object.entries(titles)
    .sort(([left], [right]) => left.localeCompare(right))
    .find(([, value]) => typeof value === "string" && value.trim());
  return typeof fallback?.[1] === "string" ? fallback[1] : "";
}

// isImageDrag reports whether the drag carries an image asset (folders
// and non-image files are not valid image drops).
export const isImageDrag = (event: DragEvent): boolean => {
  const data = event.dataTransfer;
  if (!data || !data.types.includes("text/tonkago-asset")) {
    return false;
  }
  const mime = data.getData("text/tonkago-asset-mime");
  return mime === "" || mime.startsWith("image/");
};

// isBuiltInEditableKind reports whether the marker type is one of the
// core editable types with a dedicated editor branch in injectEditable.
// Custom editable types (disk-loaded bundles) carry their widget as
// data-tonkago-editor-kind and fall back to the generic widget.
export function isBuiltInEditableKind(kind: string): boolean {
  return ["input", "textarea", "wysiwyg", "image", "link", "select", "core/checkbox", "core/multiselect", "core/table", "core/numeric", "core/date", "core/pdf", "core/video", "core/snippet", "core/renderlet", "core/relation", "core/relations", "core/block", "core/embed"].includes(kind);
}

// parseInternalTarget extracts the element of an internal link target: a
// stored reference (document:<id>, asset:<id>) or the asset URL
// (/asset/<id>) that rich text keeps. Other targets are external.
export function parseInternalTarget(target: string): { kind: "document" | "asset"; id: number } | null {
  const ref = parseRef(target);
  if (ref) return ref;
  const match = /^\/asset\/(\d+)$/.exec(target.trim());
  return match ? { kind: "asset", id: Number(match[1]) } : null;
}
