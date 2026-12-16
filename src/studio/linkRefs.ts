// Internal link references are stored canonical: "document:<id>" and
// "asset:<id>". The server turns them into URLs on save (rich-text
// hrefs) and on render (link values), so a moved document keeps its
// links. Everything else is an ordinary URL (https, mailto:, tel:, paths).
export type RefKind = "document" | "asset";

export interface LinkRef {
  kind: RefKind;
  id: number;
}

export function refValue(kind: RefKind, id: number): string {
  return `${kind}:${id}`;
}

export function parseRef(value: string): LinkRef | null {
  const match = /^(document|asset):(\d+)$/.exec(value.trim());
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return { kind: match[1] as RefKind, id };
}
