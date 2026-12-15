// Pure iframe-editor helpers extracted from IframeLayoutEditor:
// asset metadata text, drag detection and internal-target
// parsing. No DOM mounting — unit-tested.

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

export function assetTitleText(metadata: AssetMetadataLike): string {
  return typeof metadata?.title === "string" ? metadata.title : "";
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

// parseInternalTarget extracts the element of an internal link target
// (`/_tonkago/document/<id>` or `/asset/<id>`); other targets are external.
export function parseInternalTarget(target: string): { kind: "document" | "asset"; id: number } | null {
  const match = /^\/(?:_tonkago\/document|asset)\/(\d+)/.exec(target);
  if (!match) return null;
  return { kind: target.startsWith("/asset/") ? "asset" : "document", id: Number(match[1]) };
}
