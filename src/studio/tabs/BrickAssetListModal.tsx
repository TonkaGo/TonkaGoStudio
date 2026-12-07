import { useState } from "react";
import type { ClassField } from "../../api/types";
import { ReferenceInput } from "../ui/ReferenceInput";

const assetsField: ClassField = { name: "assets", type: "assets" };
const imagesField: ClassField = { name: "images", type: "assets", allowed: ["image"] };

function readAssetList(value: unknown): number[] {
  if (value == null || value === "") return [];
  const items = typeof value === "string" ? value.split(",") : value;
  if (!Array.isArray(items)) throw new Error("Die gespeicherte Asset-Liste ist ungültig und wurde nicht verändert.");
  return items.map((item: unknown) => {
    const text = typeof item === "string" ? item.trim() : String(item);
    const id = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(id) || id < 1) {
      throw new Error("Die gespeicherte Asset-Liste ist ungültig und wurde nicht verändert.");
    }
    return id;
  });
}

interface Props {
  label: string;
  value: unknown;
  imagesOnly: boolean;
  folderActive: boolean;
  onApply: (value: number[]) => void;
  onClose: () => void;
}

export function BrickAssetListModal({ label, value, imagesOnly, folderActive, onApply, onClose }: Props) {
  const [initial] = useState(() => {
    try {
      return { value: JSON.stringify(readAssetList(value)), error: null };
    } catch (error) {
      return { value: "", error: error instanceof Error ? error.message : "Asset-Liste konnte nicht gelesen werden." };
    }
  });
  const [selection, setSelection] = useState(initial.value);
  return (
    <div className="search-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="search-modal brick-settings-modal" role="dialog" aria-modal="true"
        aria-label={label} onClick={(event) => event.stopPropagation()}>
        <h3>{label}</h3>
        {initial.error ? <p role="alert">{initial.error}</p> : (
          <ReferenceInput field={imagesOnly ? imagesField : assetsField} value={selection} onChange={setSelection} />
        )}
        {folderActive && <p className="hint">Der gewählte Ordner bestimmt die Galerie. Diese Liste wird verwendet, wenn kein Ordner gewählt ist.</p>}
        <p className="hint">Die Vorschau aktualisiert sich nach dem manuellen Speichern des Dokuments.</p>
        <div className="brick-settings-actions">
          <button type="button" disabled={!!initial.error || selection === initial.value}
            onClick={() => onApply(readAssetList(JSON.parse(selection)))}>Übernehmen</button>
          <button type="button" onClick={onClose}>Abbrechen</button>
        </div>
      </div>
    </div>
  );
}
