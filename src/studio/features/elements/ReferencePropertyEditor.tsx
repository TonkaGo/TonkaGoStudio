// ReferencePropertyEditor: the drag-and-drop reference editor for
// document/asset/object property values (editor-style). Values are
// stored as the plain element ID string; the resolved path is shown
// as a chip. Dropping a tree node of the matching kind fills the ID
// (validated against the tree API, folders rejected); the picker
// button opens the shared ElementSelector. Clearing resets to "".
import { t, useT } from "../../i18n";
import { useEffect, useState, type DragEvent } from "react";

import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { getObject } from "../../../api/endpoints";
import { ElementSelector, type ElementSelectorKind } from "../../ui/ElementSelector";
import { Icon } from "../../ui/Icon";
import { messageOf } from "../../shared/messages";

interface Props {
  type: ElementSelectorKind;
  value: string;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (value: string) => void;
}

const KIND_LABEL_KEYS: Record<ElementSelectorKind, string> = {
  document: "properties.type_document",
  asset: "properties.type_asset",
  object: "properties.type_object",
};

export function ReferencePropertyEditor({ type, value, disabled, ariaLabel, onChange }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const elementID = value.trim() === "" ? null : Number(value);

  useEffect(() => {
    let active = true;
    setPath(null);
    setError(null);
    if (elementID === null || !Number.isSafeInteger(elementID) || elementID < 1) {
      return () => {
        active = false;
      };
    }
    void resolvePath(type, elementID)
      .then((resolved) => {
        if (active) setPath(resolved);
      })
      .catch((err) => {
        if (active) setError(messageOf(err));
      });
    return () => {
      active = false;
    };
  }, [type, elementID]);

  const acceptDrop = async (id: number) => {
    setError(null);
    try {
      const resolved = await resolvePath(type, id);
      setPath(resolved);
      onChange(String(id));
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const mime = `text/tonkago-${type}`;
    if (!event.dataTransfer.types.includes(mime)) {
      setError(t("extras.property_drop_wrong_kind", { kind: t(KIND_LABEL_KEYS[type]) }));
      return;
    }
    const id = Number(event.dataTransfer.getData(mime));
    if (!Number.isSafeInteger(id) || id < 1) {
      setError(t("selector.invalid_element_id"));
      return;
    }
    void acceptDrop(id);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    const mime = `text/tonkago-${type}`;
    if (event.dataTransfer.types.includes(mime)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "link";
      setDragOver(true);
    }
  };

  const onDragLeave = () => setDragOver(false);

  return (
    <div
      className={`reference-property-editor extras-property-value${dragOver ? " is-drag-over" : ""}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <span className="reference-property-icon" aria-hidden>
        <Icon name="link" aria-hidden />
      </span>
      {elementID !== null && Number.isSafeInteger(elementID) && elementID > 0 ? (
        <span className="reference-property-chip" title={`${t(KIND_LABEL_KEYS[type])} #${elementID}`}>
          {path ?? `#${elementID}`}
        </span>
      ) : (
        <span className="reference-property-chip is-empty">
          {t("extras.property_reference_id", { kind: t(KIND_LABEL_KEYS[type]) })}
        </span>
      )}
      <button
        type="button"
        className="reference-property-pick"
        disabled={disabled}
        aria-label={t("selector.pick_element")}
        title={t("selector.pick_element")}
        onClick={() => setOpen(true)}
      >
        <Icon name="add_link" aria-hidden />
      </button>
      {elementID !== null && (
        <button
          type="button"
          className="reference-property-pick"
          disabled={disabled}
          aria-label={t("selector.remove_relation")}
          title={t("selector.remove_relation")}
          onClick={() => onChange("")}
        >
          <Icon name="close" aria-hidden />
        </button>
      )}
      {error && <span role="alert" className="reference-property-error">{error}</span>}
      <ElementSelector
        open={open}
        kinds={[type]}
        title={t("selector.pick_element")}
        onClose={() => setOpen(false)}
        onPick={(_kind, id) => {
          void acceptDrop(id);
        }}
      />
      {ariaLabel ? <span className="sr-only">{ariaLabel}</span> : null}
    </div>
  );
}

async function resolvePath(kind: ElementSelectorKind, id: number): Promise<string> {
  if (kind === "document") {
    const document = await getDocument(id);
    if (document.type === "folder") throw new Error(t("selector.document_folder_unavailable"));
    return document.path;
  }
  if (kind === "asset") {
    const asset = await getAsset(id);
    if (asset.type === "folder") throw new Error(t("selector.asset_folder_unavailable"));
    return asset.path;
  }
  const detail = await getObject(id);
  if (detail.object.type !== "object") throw new Error(t("selector.object_folder_unavailable"));
  return detail.object.path;
}
