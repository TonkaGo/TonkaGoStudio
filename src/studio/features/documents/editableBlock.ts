import { t } from "../../i18n";
const blockItemIDPattern = /^[A-Za-z0-9_-]{1,64}$/;
const maxBlockItems = 50;

export function parseBlockItemIDs(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== "object" || parsed === null || Array.isArray(parsed)
    || Object.keys(parsed).length !== 1
    || !("items" in parsed) || !Array.isArray(parsed.items)
    || parsed.items.length > maxBlockItems
    || !parsed.items.every((id) => typeof id === "string" && blockItemIDPattern.test(id))
    || new Set(parsed.items).size !== parsed.items.length
  ) {
    throw new Error(t("documents.invalid_blocks"));
  }
  return parsed.items;
}

export function moveBlockItem(ids: string[], id: string, offset: -1 | 1): string[] {
  const index = ids.indexOf(id);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const result = [...ids];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}
