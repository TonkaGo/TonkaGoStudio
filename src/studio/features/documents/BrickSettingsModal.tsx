import { useState } from "react";
import { getAsset, listAssetChildren } from "../../../api/assets";
import { ElementSelector } from "../../ui/ElementSelector";
import type { BrickField } from "./IframeLayoutEditor";

interface Props {
  label: string;
  settings: BrickField[];
  data: Record<string, unknown>;
  thumbnailNames: string[] | null;
  thumbnailError: string | null;
  onApply: (values: Record<string, string>) => void;
  onClose: () => void;
}

export function BrickSettingsModal({ label, settings, data, thumbnailNames, thumbnailError, onApply, onClose }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(settings.map((field) => {
      const value = data[field.name];
      return [field.name, typeof value === "string" ? value : ""];
    })),
  );
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [invalidFields, setInvalidFields] = useState<string[]>(() =>
    settings.filter((field) => data[field.name] != null && typeof data[field.name] !== "string").map((field) => field.name),
  );
  const [selecting, setSelecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const setValue = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setInvalidFields((current) => current.filter((field) => field !== name));
    setError(null);
  };

  const chooseFolder = async (name: string, id: number) => {
    setChecking(true);
    try {
      const asset = await getAsset(id);
      if (asset.type !== "folder") throw new Error("Bitte einen Asset-Ordner auswählen.");
      await listAssetChildren(id);
      setValue(name, String(id));
      setPaths((current) => ({ ...current, [name]: asset.path }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Asset-Ordner konnte nicht ausgewählt werden.");
    } finally {
      setChecking(false);
    }
  };

  const invalidSelect = settings.some((field) =>
    (field.type === "select" && values[field.name] !== "" &&
      !field.options?.some((option) => option.value === values[field.name])) ||
    (field.type === "thumbnail" && thumbnailNames !== null && values[field.name] !== "" &&
      !thumbnailNames.includes(values[field.name])),
  );
  const thumbnailUnavailable = settings.some((field) => field.type === "thumbnail") && thumbnailNames === null;

  return (
    <>
      <div className="search-modal-backdrop" role="presentation" onClick={onClose}>
        <div className="search-modal brick-settings-modal" role="dialog" aria-modal="true"
          aria-label={`Block-Einstellungen: ${label}`} onClick={(event) => event.stopPropagation()}>
          <h3>Block-Einstellungen: {label}</h3>
          {settings.map((field) => (
            <div key={field.name} className="brick-setting">
              <span>{field.label || field.name}</span>
              {field.type === "select" ? (
                <select aria-label={field.label || field.name} value={values[field.name]} onChange={(event) => setValue(field.name, event.target.value)}>
                  <option value="">— Keine Auswahl —</option>
                  {values[field.name] && !field.options?.some((option) => option.value === values[field.name]) && (
                    <option value={values[field.name]} disabled>{values[field.name]} (nicht mehr verfügbar)</option>
                  )}
                  {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : field.type === "thumbnail" ? (
                <select aria-label={field.label || field.name} value={values[field.name]} disabled={thumbnailNames === null}
                  onChange={(event) => setValue(field.name, event.target.value)}>
                  <option value="">{thumbnailNames === null ? "Thumbnails werden geladen …" : "Standard (thumb)"}</option>
                  {thumbnailNames !== null && values[field.name] && !thumbnailNames.includes(values[field.name]) && (
                    <option value={values[field.name]} disabled>{values[field.name]} (nicht mehr verfügbar)</option>
                  )}
                  {thumbnailNames?.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              ) : field.type === "asset_folder" ? (
                <span className="brick-setting-folder">
                  <span>{values[field.name] ? paths[field.name] || `Asset-Ordner #${values[field.name]}` : "Kein Ordner ausgewählt"}</span>
                  <button type="button" disabled={checking} onClick={() => setSelecting(field.name)}>Ordner auswählen</button>
                  {(values[field.name] || invalidFields.includes(field.name)) &&
                    <button type="button" disabled={checking} onClick={() => setValue(field.name, "")}>Entfernen</button>}
                </span>
              ) : <span role="alert">Unbekannter Einstellungstyp: {field.type}</span>}
            </div>
          ))}
          {invalidSelect && <p role="alert">Eine gespeicherte Auswahl ist nicht mehr verfügbar. Bitte korrigieren.</p>}
          {invalidFields.length > 0 && <p role="alert">Ungültige Einstellungen: {invalidFields.join(", ")}. Bitte korrigieren.</p>}
          {error && <p role="alert">{error}</p>}
          {thumbnailError && thumbnailUnavailable && <p role="alert">Thumbnails konnten nicht geladen werden: {thumbnailError}</p>}
          <p className="hint">Die Seitenvorschau aktualisiert sich nach dem Speichern des Dokuments.</p>
          <div className="brick-settings-actions">
            <button type="button" disabled={checking || invalidSelect || invalidFields.length > 0 || thumbnailUnavailable}
              onClick={() => onApply(values)}>Übernehmen</button>
            <button type="button" onClick={onClose}>Abbrechen</button>
          </div>
        </div>
      </div>
      <ElementSelector open={selecting !== null} kinds={["asset"]} title="Asset-Ordner auswählen"
        onClose={() => setSelecting(null)}
        onPick={(_kind, id) => { if (selecting) void chooseFolder(selecting, id); }} />
    </>
  );
}