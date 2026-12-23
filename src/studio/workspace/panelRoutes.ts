// Sections of an editor in the URL: /admin/documents/3/versions. The section a
// tab starts with has no segment.
import type { TabKind } from "./tabsStore";

const SLUGS: Record<string, string> = {
  preview: "preview",
  eigenschaften: "properties",
  versionen: "versions",
  zeitplan: "schedule",
  abhaengigkeiten: "dependencies",
  notizen: "notes",
  tags: "tags",
  metadaten: "metadata",
  bearbeiten: "edit-image",
};

const KINDS = new Set<TabKind>(["document", "object", "asset"]);

/** The path segment of a section with its slash; empty for the first section. */
export function panelSuffix(kind: TabKind, panel: string | undefined): string {
  const slug = panel && KINDS.has(kind) ? SLUGS[panel] : undefined;
  return slug ? `/${slug}` : "";
}

/** The section of a path segment; empty means the first section. */
export function panelFromSlug(slug: string | undefined): string {
  return Object.keys(SLUGS).find((panel) => SLUGS[panel] === slug) ?? "";
}
