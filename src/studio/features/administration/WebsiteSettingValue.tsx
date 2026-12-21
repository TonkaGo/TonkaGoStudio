import { StudioInput } from "../../ui/StudioFormElements";
// Value cell of a website setting: text, or a link to a document,
// asset or object (shown as kind icon + path, picked via the element
// selector or dropped from the trees).
import { useEffect, useState } from "react";

import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { getObject } from "../../../api/endpoints";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { DRAG_TYPES, ElementSelector, type ElementSelectorKind } from "../../ui/ElementSelector";
import type { GridEditorProps } from "../../ui/DataGrid";

export type WebsiteSettingType = "text" | ElementSelectorKind;

export const LINK_ICONS: Record<ElementSelectorKind, string> = { document: "description", asset: "image", object: "category" };

export const isLinkType = (type: string): type is ElementSelectorKind => type === "document" || type === "asset" || type === "object";

// Paths of linked elements, resolved once per kind and id.
const pathCache = new Map<string, Promise<string>>();

function elementPath(kind: ElementSelectorKind, id: number): Promise<string> {
  const key = `${kind}:${id}`;
  let cached = pathCache.get(key);
  if (!cached) {
    const load = kind === "document" ? getDocument(id) : kind === "asset" ? getAsset(id) : getObject(id).then((detail) => detail.object);
    cached = Promise.resolve(load).then((element) => element.path).catch(() => "");
    pathCache.set(key, cached);
  }
  return cached;
}

/** Remembers the path of an element that was just picked or dropped. */
export function rememberElementPath(kind: ElementSelectorKind, id: number, path: string) {
  if (path) pathCache.set(`${kind}:${id}`, Promise.resolve(path));
}

/** Kind of a drag that carries a tree element, or null. */
export function draggedLinkKind(types: readonly string[]): ElementSelectorKind | null {
  return (Object.keys(DRAG_TYPES) as ElementSelectorKind[]).find((kind) => types.includes(DRAG_TYPES[kind])) ?? null;
}

/** Element id of a drag with the given kind (0 when invalid). */
export function draggedLinkID(data: DataTransfer, kind: ElementSelectorKind): number {
  const id = Number(data.getData(DRAG_TYPES[kind]));
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

export function LinkedElement({ kind, value }: { kind: ElementSelectorKind; value: string }) {
  const t = useT();
  const id = Number(value);
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setPath(null);
    if (Number.isSafeInteger(id) && id > 0) {
      void elementPath(kind, id).then((resolved) => {
        if (active) setPath(resolved);
      });
    }
    return () => {
      active = false;
    };
  }, [kind, id]);
  if (!value) return <span className="data-grid-placeholder">{t("website.drop_hint")}</span>;
  return (
    <span className="data-grid-ref" title={path || `#${value}`}>
      <Icon name={LINK_ICONS[kind]} aria-hidden />
      <span>{path === null ? `#${value}` : path || `#${value} (${t("website.missing_element")})`}</span>
    </span>
  );
}

/** In-cell editor: text input for text settings, element picker for links. */
export function WebsiteValueEditor({ row, value, commit, cancel }: GridEditorProps<{ type: string }>) {
  const t = useT();
  const [draft, setDraft] = useState(String(value ?? ""));
  if (isLinkType(row.type)) {
    return (
      <ElementSelector
        open
        kinds={[row.type]}
        title={t("selector.pick_element")}
        onClose={cancel}
        onPick={(kind, id, path) => {
          rememberElementPath(kind, id, path);
          commit(String(id));
        }}
      />
    );
  }
  return (
    <StudioInput
      className="data-grid-editor"
      autoFocus
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") cancel();
        else if (event.key === "Enter") commit(draft);
      }}
    />
  );
}
