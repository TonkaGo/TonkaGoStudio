import { useEffect, useState, type DragEvent } from "react";

import { getAsset } from "../../api/assets";
import { getDocument } from "../../api/documents";
import { getObject, listClasses } from "../../api/endpoints";
import type { ClassField } from "../../api/types";
import { ElementSelector, type ElementSelectorKind } from "./ElementSelector";
import { Icon } from "./Icon";

interface Reference {
  type: ElementSelectorKind;
  id: number;
}

function readReferences(value: string, multiple: boolean, defaultKind: ElementSelectorKind): Reference[] {
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  const items = multiple ? parsed : [parsed];
  if (!Array.isArray(items)) throw new Error("Ungültige gespeicherte Relation.");
  return items.map((item: unknown) => {
    if (typeof item === "number" && Number.isSafeInteger(item) && item > 0) return { type: defaultKind, id: item };
    if (typeof item === "string" && /^[1-9]\d*$/.test(item) && Number.isSafeInteger(Number(item))) return { type: defaultKind, id: Number(item) };
    if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error("Ungültige gespeicherte Relation.");
    const ref = item as Record<string, unknown>;
    if ((ref.type !== "object" && ref.type !== "asset" && ref.type !== "document") ||
      typeof ref.id !== "number" || !Number.isSafeInteger(ref.id) || ref.id < 1) {
      throw new Error("Ungültige gespeicherte Relation.");
    }
    return { type: ref.type, id: ref.id };
  });
}

async function resolveReference(ref: Reference, field: ClassField): Promise<string> {
  const assetField = field.type === "asset" || field.type === "assets";
  if (assetField && ref.type !== "asset") throw new Error("Dieses Feld erlaubt nur Assets.");
  if (!assetField && field.allowed?.length && !field.allowed.includes(ref.type)) throw new Error("Diese Elementart ist nicht erlaubt.");
  if (ref.type === "asset") {
    const asset = await getAsset(ref.id);
    if (asset.type === "folder") throw new Error("Asset-Ordner können nicht ausgewählt werden.");
    const allowedTypes = assetField ? field.allowed : field.allowed_asset_types;
    if (allowedTypes?.length && !allowedTypes.includes(asset.type)) throw new Error("Dieser Asset-Typ ist nicht erlaubt.");
    return asset.path;
  }
  if (ref.type === "document") {
    const document = await getDocument(ref.id);
    if (document.type === "folder") throw new Error("Dokumentordner können nicht ausgewählt werden.");
    if (field.allowed_document_types?.length && !field.allowed_document_types.includes(document.type)) throw new Error("Dieser Dokumenttyp ist nicht erlaubt.");
    return document.path;
  }
  const detail = await getObject(ref.id);
  if (detail.object.type !== "object") throw new Error("Objektordner können nicht ausgewählt werden.");
  if (field.allowed_classes?.length) {
    const classes = await listClasses();
    const objectClass = classes.find((item) => item.id === detail.object.class_id);
    if (!objectClass || !field.allowed_classes.some((allowed) => allowed === objectClass.name || allowed === objectClass.key)) {
      throw new Error("Diese Objektklasse ist nicht erlaubt.");
    }
  }
  return detail.object.path;
}

export function ReferenceInput({ field, value, onChange }: { field: ClassField; value: string; onChange: (value: string) => void }) {
  const multiple = field.type === "relations" || field.type === "assets";
  const assetField = field.type === "asset" || field.type === "assets";
  const defaultKind = assetField ? "asset" : "object";
  const [open, setOpen] = useState(false);
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  let references: Reference[];
  let parseError: string | null = null;
  try {
    references = readReferences(value, multiple, defaultKind);
  } catch (err) {
    references = [];
    parseError = err instanceof Error ? err.message : "Ungültige gespeicherte Relation.";
  }

  useEffect(() => {
    let active = true;
    let refs: Reference[];
    try {
      refs = readReferences(value, multiple, defaultKind);
    } catch {
      return () => { active = false; };
    }
    void Promise.all(refs.map(async (ref) => {
      try {
        return [`${ref.type}:${ref.id}`, await resolveReference(ref, field)] as const;
      } catch (err) {
        return [`${ref.type}:${ref.id}`, err instanceof Error ? err.message : "Laden fehlgeschlagen"] as const;
      }
    })).then((rows) => { if (active) setPaths(Object.fromEntries(rows)); });
    return () => { active = false; };
  }, [value, multiple, defaultKind, field]);

  const choose = async (ref: Reference) => {
    if (parseError) {
      setError(parseError);
      return;
    }
    setError(null);
    try {
      await resolveReference(ref, field);
      if (multiple && references.some((entry) => entry.type === ref.type && entry.id === ref.id)) {
        throw new Error("Dieses Element ist bereits ausgewählt.");
      }
      const next = multiple ? [...references, ref] : [ref];
      onChange(JSON.stringify(assetField ? (multiple ? next.map((item) => item.id) : ref.id) : (multiple ? next : ref)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Element konnte nicht ausgewählt werden.");
    }
  };
  const remove = (index: number) => {
    const remaining = references.filter((_, position) => position !== index);
    onChange(multiple ? JSON.stringify(assetField ? remaining.map((item) => item.id) : remaining) : "");
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kinds: ElementSelectorKind[] = ["object", "asset", "document"];
    const kind = kinds.find((candidate) => event.dataTransfer.types.includes(`text/tonkago-${candidate}`));
    if (!kind) {
      setError("Bitte ein Element aus einem TonkaGo-Baum ziehen.");
      return;
    }
    const id = Number(event.dataTransfer.getData(`text/tonkago-${kind}`));
    if (!Number.isSafeInteger(id) || id < 1) {
      setError("Ungültige Element-ID.");
      return;
    }
    void choose({ type: kind, id });
  };
  const kinds = (["object", "asset", "document"] as ElementSelectorKind[]).filter(
    (kind) => assetField ? kind === "asset" : !field.allowed?.length || field.allowed.includes(kind),
  );
  return (
    <div className="reference-input" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      {references.map((ref, index) => (
        <div className="reference-input-item" key={`${ref.type}:${ref.id}:${index}`}>
          <span>{ref.type}: {paths[`${ref.type}:${ref.id}`] ?? `#${ref.id}`}</span>
          <button type="button" onClick={() => remove(index)} aria-label="Relation entfernen"><Icon name="close" aria-hidden /></button>
        </div>
      ))}
      {(parseError || error) && <p role="alert">{parseError || error}</p>}
      <button type="button" disabled={!!parseError || kinds.length === 0} onClick={() => setOpen(true)}>
        {multiple ? "Element hinzufügen" : "Element auswählen"}
      </button>
      <small className="hint">Oder ein Element aus dem Baum hierher ziehen.</small>
      <ElementSelector open={open} kinds={kinds} title={assetField ? "Asset auswählen" : "Relation auswählen"} onClose={() => setOpen(false)}
        onPick={(type, id) => { void choose({ type, id }); }} />
    </div>
  );
}
