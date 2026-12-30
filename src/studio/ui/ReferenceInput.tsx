import { isElementDrag, markDrop, showDrop } from "./dragDrop";
// ReferenceInput: the one global reference input of the studio
// (editor-style, like element inputs). It looks like a
// text input: resolved paths as chips inside a dashed drop field,
// ID stored underneath. Dragging a tree node of an allowed kind
// onto the field validates the selection, including folder paths. The
// picker button opens the shared ElementSelector; the X clears.
// Used by object fields, element properties, predefined defaults,
// link targets and brick settings — never build a second one.
import { t, useT } from "../i18n";
import { useEffect, useRef, useState, type DragEvent } from "react";

import { getAsset } from "../../api/assets";
import { getDocument } from "../../api/documents";
import { getObject, listClasses } from "../../api/endpoints";
import type { ClassField } from "../../api/types";
import { ElementSelector, type ElementSelectorKind } from "./ElementSelector";
import { TokenListField } from "./TokenListField";
import { moveToken } from "./tokenList";
import { Icon } from "./Icon";
import { messageOf } from "../shared/messages";
import { pushErrorToast } from "./toastStore";

export interface ReferenceValue {
  type: ElementSelectorKind;
  id: number;
}

// ReferenceInputProps is the single public API of the component.
// Exactly one of `value` (serialized field value) or
// `references`+`onReferencesChange` (typed lists, e.g. properties
// with a fixed kind) is used; `field` carries the object-field
// restrictions (allowed kinds/types/classes) when present.
export interface ReferenceInputProps {
  field?: ClassField;
  value?: string;
  // A single editable workspace path uses the same picker and tree drops.
  editablePath?: boolean;
  onResolving?: (pending: boolean) => void;
  onChange?: (value: string) => void;
  references?: ReferenceValue[];
  onReferencesChange?: (references: ReferenceValue[]) => void;
  multiple?: boolean;
  // Caps the number of references for multi-value fields (0/unset
  // from the field definition means unlimited); single fields are
  // always capped at 1.
  maxItems?: number;
  allowedKinds?: ElementSelectorKind[];
  fixedKind?: ElementSelectorKind;
  disabled?: boolean;
  ariaLabel?: string;
  // Limits the elements to these types of their kind, for example "email" for
  // documents or "folder" for objects.
  types?: string[];
  // Shown while nothing is selected.
  emptyLabel?: string;
  // Longest path of an editable path field.
  maxLength?: number;
  // Replaces the own dialog, for pages inside a bundle iframe.
  pickElement?: (kinds: ElementSelectorKind[], types?: string[]) => Promise<ReferenceValue | null>;
}

const ALL_KINDS: ElementSelectorKind[] = ["document", "asset", "object"];
const KIND_LABEL_KEYS: Record<ElementSelectorKind, string> = {
  document: "properties.type_document",
  asset: "properties.type_asset",
  object: "properties.type_object",
};

function readReferences(value: string, multiple: boolean, defaultKind: ElementSelectorKind): ReferenceValue[] {
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  const items = multiple ? parsed : [parsed];
  if (!Array.isArray(items)) throw new Error(t("selector.invalid_saved_relation"));
  return items.map((item: unknown) => {
    if (typeof item === "number" && Number.isSafeInteger(item) && item > 0) return { type: defaultKind, id: item };
    if (typeof item === "string" && /^[1-9]\d*$/.test(item) && Number.isSafeInteger(Number(item))) return { type: defaultKind, id: Number(item) };
    if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error(t("selector.invalid_saved_relation"));
    const ref = item as Record<string, unknown>;
    if ((ref.type !== "object" && ref.type !== "asset" && ref.type !== "document") ||
      typeof ref.id !== "number" || !Number.isSafeInteger(ref.id) || ref.id < 1) {
      throw new Error(t("selector.invalid_saved_relation"));
    }
    return { type: ref.type, id: ref.id };
  });
}

function serializeReferences(references: ReferenceValue[], multiple: boolean, assetField: boolean, fixedKind?: ElementSelectorKind): string {
  if (fixedKind) {
    return multiple ? JSON.stringify(references.map((ref) => ref.id)) : references.length > 0 ? String(references[0].id) : "";
  }
  if (assetField) {
    return multiple ? JSON.stringify(references.map((ref) => ref.id)) : references.length > 0 ? String(references[0].id) : "";
  }
  return multiple ? JSON.stringify(references) : references.length > 0 ? JSON.stringify(references[0]) : "";
}

export async function resolveReference(ref: ReferenceValue, field?: ClassField, types?: string[]): Promise<string> {
  const assetField = field?.type === "asset" || field?.type === "assets";
  if (assetField && ref.type !== "asset") throw new Error(t("selector.assets_only_field"));
  if (!assetField && field?.allowed?.length && !field.allowed.includes(ref.type)) throw new Error(t("selector.kind_not_allowed"));
  if (ref.type === "asset") {
    const asset = await getAsset(ref.id);
    if (types?.length && !types.includes(asset.type)) throw new Error(t("selector.asset_type_not_allowed"));
    if (asset.type === "folder") return asset.path;
    const allowedTypes = assetField ? field?.allowed : field?.allowed_asset_types;
    if (allowedTypes?.length && !allowedTypes.includes(asset.type)) throw new Error(t("selector.asset_type_not_allowed"));
    return asset.path;
  }
  if (ref.type === "document") {
    const document = await getDocument(ref.id);
    if (types?.length && !types.includes(document.type)) throw new Error(t("selector.document_type_not_allowed"));
    if (document.type === "folder") return document.path;
    if (field?.allowed_document_types?.length && !field.allowed_document_types.includes(document.type)) throw new Error(t("selector.document_type_not_allowed"));
    return document.path;
  }
  const detail = await getObject(ref.id);
  if (types?.length && !types.includes(detail.object.type)) throw new Error(t("bricks.object_type_not_allowed"));
  if (detail.object.type === "folder") return detail.object.path;
  if (field?.allowed_classes?.length) {
    const classes = await listClasses();
    const objectClass = classes.find((item) => item.id === detail.object.class_id);
    if (!objectClass || !field.allowed_classes.some((allowed) => allowed === objectClass.name || allowed === objectClass.key)) {
      throw new Error(t("selector.class_not_allowed"));
    }
  }
  return detail.object.path;
}

export function ReferenceInput({
  field,
  value = "",
  editablePath = false,
  onResolving,
  onChange,
  references: controlledReferences,
  onReferencesChange,
  multiple: multipleProp,
  maxItems: maxItemsProp,
  allowedKinds,
  fixedKind,
  disabled = false,
  ariaLabel,
  types,
  emptyLabel,
  maxLength,
  pickElement,
}: ReferenceInputProps) {
  const t = useT();
  const assetField = field?.type === "asset" || field?.type === "assets";
  const multiple = multipleProp ?? (field?.type === "relations" || field?.type === "assets");
  const effectiveMax = multiple
    ? (maxItemsProp ?? (field?.max_items && field.max_items > 0 ? field.max_items : undefined))
    : 1;
  const defaultKind: ElementSelectorKind = fixedKind ?? (assetField ? "asset" : "object");
  const kinds: ElementSelectorKind[] = fixedKind
    ? [fixedKind]
    : allowedKinds && allowedKinds.length > 0
      ? allowedKinds
      : assetField
        ? ["asset"]
        : field?.allowed?.length
          ? (field.allowed.filter((kind) => ALL_KINDS.includes(kind as ElementSelectorKind)) as ElementSelectorKind[])
          : ALL_KINDS;
  const [open, setOpen] = useState(false);
  const [, setError] = useState<string | null>(null);
  const [paths, setPaths] = useState<Record<string, string>>({});

  let references: ReferenceValue[];
  let parseError: string | null = null;
  if (editablePath) {
    references = [];
  } else if (controlledReferences) {
    references = controlledReferences;
  } else {
    try {
      references = readReferences(value, multiple, defaultKind);
    } catch (err) {
      references = [];
      parseError = err instanceof Error ? err.message : t("documents.invalid_relation_value");
    }
  }

  const refsKey = references.map((ref) => `${ref.type}:${ref.id}`).join(",");
  useEffect(() => {
    let active = true;
    const refs: ReferenceValue[] = refsKey ? refsKey.split(",").map((entry) => {
      const [type, id] = entry.split(":");
      return { type: type as ElementSelectorKind, id: Number(id) };
    }) : [];
    if (refs.length === 0) {
      setPaths({});
      return () => {
        active = false;
      };
    }
    void Promise.all(refs.map(async (ref) => {
      try {
        return [`${ref.type}:${ref.id}`, await resolveReference(ref, field)] as const;
      } catch (err) {
        return [`${ref.type}:${ref.id}`, messageOf(err)] as const;
      }
    })).then((rows) => {
      if (active) setPaths(Object.fromEntries(rows));
    });
    return () => {
      active = false;
    };
    // field identity changes with every parent render; refsKey is the
    // effective dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refsKey]);

  const emit = (next: ReferenceValue[]) => {
    if (onReferencesChange) {
      onReferencesChange(next);
      return;
    }
    onChange?.(serializeReferences(next, multiple, assetField, fixedKind));
  };

  const latestPick = useRef(0);
  const choose = async (ref: ReferenceValue) => {
    if (parseError) {
      setError(parseError);
      return;
    }
    const pick = ++latestPick.current;
    onResolving?.(true);
    try {
      const path = await resolveReference(ref, field, types);
      if (editablePath) {
        if (pick === latestPick.current && path.startsWith("/")) onChange?.(path);
        return;
      }
      if (multiple && references.some((entry) => entry.type === ref.type && entry.id === ref.id)) {
        throw new Error(t("selector.already_selected"));
      }
      if (multiple && effectiveMax !== undefined && references.length >= effectiveMax) {
        throw new Error(t("selector.max_items_reached", { max: effectiveMax }));
      }
      emit(multiple ? [...references, ref] : [ref]);
    } catch (err) {
      pushErrorToast(err instanceof Error ? err.message : t("selector.pick_failed"));
    } finally {
      onResolving?.(false);
    }
  };

  // Window listeners (registered once below) must always call the
  // freshest choose — references/emit change on every render, and a
  // stale closure would silently drop the picked element.
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  const remove = (index: number) => {
    emit(references.filter((_, position) => position !== index));
  };

  // The practical drop target in grids is the whole table cell,
  // not just the small field. Listen at the window and accept when
  // the drag is over this field's host cell (or the field itself):
  // reliable even if the grid re-rendered since mount.
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const inMyCell = (target: EventTarget | null) => {
      const root = rootRef.current;
      if (!root || !(target instanceof Node)) return false;
      if (root.contains(target)) return true;
      const cell = root.closest("td");
      return cell !== null && cell.contains(target);
    };
    const over = (event: globalThis.DragEvent) => {
      if (!inMyCell(event.target)) return;
      const isTonkaDrag = ["document", "asset", "object"].some((kind) =>
        event.dataTransfer?.types.includes("text/tonkago-" + kind),
      );
      if (!isTonkaDrag) return;
      event.preventDefault();
      if (event.dataTransfer) {
        const allowed = !disabled && kinds.some((kind) => event.dataTransfer?.types.includes("text/tonkago-" + kind));
        event.dataTransfer.dropEffect = allowed ? "copy" : "none";
        if (rootRef.current) markDrop(rootRef.current, allowed ? "into" : "invalid");
      }
    };
    const drop = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || disabled || !inMyCell(event.target)) return;
      event.preventDefault();
      const kind = kinds.find((candidate) => event.dataTransfer?.types.includes("text/tonkago-" + candidate));
      if (!kind) {
        pushErrorToast(t("selector.drop_hint"));
        return;
      }
      const id = Number(event.dataTransfer?.getData("text/tonkago-" + kind));
      if (!Number.isSafeInteger(id) || id < 1) {
        pushErrorToast(t("selector.invalid_element_id"));
        return;
      }
      void chooseRef.current({ type: kind, id });
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
    // kinds/choose identity changes are intentional: rebind on kind change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, kinds.join(",")]);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    if (disabled) return;
    const kind = kinds.find((candidate) => event.dataTransfer.types.includes(`text/tonkago-${candidate}`));
    if (!kind) {
      pushErrorToast(t("selector.drop_hint"));
      return;
    }
    const id = Number(event.dataTransfer.getData(`text/tonkago-${kind}`));
    if (!Number.isSafeInteger(id) || id < 1) {
      pushErrorToast(t("selector.invalid_element_id"));
      return;
    }
    void chooseRef.current({ type: kind, id });
  };

  const pick = () => {
    if (!pickElement) {
      setOpen(true);
      return;
    }
    pickElement(kinds, types)
      .then((ref) => { if (ref) void chooseRef.current(ref); })
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  const assetTypes = assetField ? field?.allowed : field?.allowed_asset_types;
  const filters = {
    types: {
      asset: types?.length ? types : assetTypes?.length ? [...new Set([...assetTypes, "folder"])] : ["image", "document", "video", "audio", "other", "folder"],
      document: types?.length ? types : field?.allowed_document_types?.length ? [...new Set([...field.allowed_document_types, "folder"])] : ["document", "snippet", "link", "email", "folder"],
      object: types?.length ? types : ["object", "folder"],
    },
    classes: field?.allowed_classes,
  };

  return (
    <div
      ref={rootRef}
      data-reference-drop={fixedKind ?? kinds.join(",")}
      className="reference-input reference-input-field"
      onDragOver={event => {
        if (!isElementDrag(event.dataTransfer.types)) return;
        const allowed = !disabled && kinds.some(kind => event.dataTransfer.types.includes(`text/tonkago-${kind}`));
        showDrop(event, allowed ? "into" : "invalid");
      }}
      onDrop={onDrop}
    >
      <span className="reference-input-icon" aria-hidden>
        <Icon name="link" aria-hidden />
      </span>
      <span className="reference-input-chips">
        {editablePath ? (
          <input
            type="text"
            value={value}
            placeholder={emptyLabel}
            maxLength={maxLength}
            disabled={disabled}
            aria-label={ariaLabel ?? t("common.path")}
            onChange={(event) => {
              latestPick.current++;
              onChange?.(event.target.value);
            }}
          />
        ) : references.length === 0 ? (
          <span className="reference-input-empty">
            {emptyLabel ?? (fixedKind
              ? t("extras.property_reference_id", { kind: t(KIND_LABEL_KEYS[fixedKind]) })
              : t("selector.drag_hint"))}
          </span>
        ) : (
          <TokenListField
            disabled={disabled}
            maxItems={effectiveMax}
            items={references.map((ref, index) => ({
              key: `${ref.type}:${ref.id}:${index}`,
              label: paths[`${ref.type}:${ref.id}`] ?? `#${ref.id}`,
              title: `${t(KIND_LABEL_KEYS[ref.type])} #${ref.id}`,
              icon: ref.type === "document" ? "description" : ref.type === "asset" ? "image" : "category",
            }))}
            onRemove={remove}
            onReorder={(from, to) => emit(moveToken(references, from, to))}
            onAdd={pick}
            addLabel={t("selector.pick_element")}
          />
        )}
      </span>
      <button
        type="button"
        className="reference-input-pick"
        disabled={disabled || !!parseError || kinds.length === 0}
        aria-label={editablePath ? t("selector.pick_element") : ariaLabel ?? t("selector.pick_element")}
        title={t("selector.pick_element")}
        onClick={pick}
      >
        <Icon name="add_link" aria-hidden />
      </button>
      {parseError && <p role="alert" className="reference-input-error">{parseError}</p>}
      <ElementSelector
        open={open}
        kinds={kinds}
        filters={filters}
        title={assetField ? t("selector.pick_asset") : t("selector.pick_relation")}
        onClose={() => setOpen(false)}
        onPick={(type, id) => {
          void choose({ type, id });
        }}
      />
    </div>
  );
}
