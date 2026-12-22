// Suggested texts and tags of an image (Integration.AssetTextTools). The
// answer comes from a bundle and an AI provider, so only known languages,
// fields and tags are used and texts are plain strings.
import { localizedAssetMap, type AssetMetadata } from "../../../api/assets";

export type SuggestedField = "alt" | "title" | "seo_description";

export interface TextSuggestion {
  key: string;
  language: string;
  field: SuggestedField;
  text: string;
  /** Text that the suggestion would replace. */
  current: string;
}

const FIELDS: { field: SuggestedField; source: string }[] = [
  { field: "alt", source: "alt" },
  { field: "title", source: "title" },
  { field: "seo_description", source: "description" },
];
const MAX_TEXT = 1000;

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function textSuggestions(answer: unknown, metadata: AssetMetadata, languages: string[]): TextSuggestion[] {
  const texts = record(record(answer).texts);
  const result: TextSuggestion[] = [];
  for (const language of languages) {
    if (!Object.hasOwn(texts, language)) continue;
    const row = record(texts[language]);
    for (const { field, source } of FIELDS) {
      const value = row[source];
      const text = typeof value === "string" ? value.trim().slice(0, MAX_TEXT) : "";
      const current = localizedAssetMap(metadata[field])[language]?.trim() ?? "";
      if (text && text !== current) result.push({ key: `${language}:${field}`, language, field, text, current });
    }
  }
  return result;
}

export function tagSuggestions<T extends { id: number }>(answer: unknown, tags: T[], assigned: number[]): T[] {
  const ids = record(answer).tags;
  if (!Array.isArray(ids)) return [];
  return tags.filter((tag) => ids.includes(tag.id) && !assigned.includes(tag.id));
}

/** Metadata change with the chosen texts; other languages stay. */
export function suggestionPatch(metadata: AssetMetadata, chosen: TextSuggestion[]): Partial<AssetMetadata> {
  const patch: Partial<AssetMetadata> = {};
  for (const { field, language, text } of chosen) {
    patch[field] = { ...localizedAssetMap(patch[field] ?? metadata[field]), [language]: text };
  }
  return patch;
}
