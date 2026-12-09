import { useState } from "react";

export interface LinkValues {
  label: string;
  target: string;
  window: string;
  parameters: string;
  anchor: string;
  title: string;
  accesskey: string;
  rel: string;
  tabindex: string;
  class: string;
}

export const emptyLink: LinkValues = {
  label: "", target: "", window: "", parameters: "", anchor: "", title: "",
  accesskey: "", rel: "", tabindex: "", class: "",
};

// readLinkValues picks the known link fields out of a stored payload.
export function readLinkValues(raw: unknown): LinkValues {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const values = { ...emptyLink };
  for (const key of Object.keys(values) as (keyof LinkValues)[]) {
    const value = source[key];
    values[key] = typeof value === "string" || typeof value === "number" ? String(value) : "";
  }
  return values;
}

interface Props {
  values: LinkValues;
  onSelectInternal: (onPick: (url: string) => void) => void;
  onApply: (next: LinkValues) => void;
  onClose: () => void;
}

const windows = [
  { value: "", label: "Standard" },
  { value: "_blank", label: "Neues Fenster (_blank)" },
  { value: "_self", label: "Gleiches Fenster (_self)" },
  { value: "_parent", label: "Eltern-Frame (_parent)" },
  { value: "_top", label: "Oberstes Fenster (_top)" },
];

// LinkEditModal edits a link editable in the ReferenceCMS layout: a "Basis"
// and an "Erweitert" tab; the pencil button in the page preview opens it.
export function LinkEditModal({ values, onSelectInternal, onApply, onClose }: Props) {
  const [draft, setDraft] = useState(values);
  const [tab, setTab] = useState<"basic" | "advanced">("basic");
  const set = (key: keyof LinkValues) => (value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const field = (key: keyof LinkValues, label: string) => (
    <label className="brick-setting">
      <span>{label}</span>
      <input value={draft[key]} onChange={(event) => set(key)(event.target.value)} />
    </label>
  );

  return (
    <div className="search-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="search-modal brick-settings-modal" role="dialog" aria-modal="true"
        aria-label="Link bearbeiten" onClick={(event) => event.stopPropagation()}>
        <h3>Link bearbeiten</h3>
        <div className="section-subnav" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "basic"} onClick={() => setTab("basic")}>Basis</button>
          <button type="button" role="tab" aria-selected={tab === "advanced"} onClick={() => setTab("advanced")}>Erweitert</button>
        </div>
        {tab === "basic" ? (
          <>
            {field("label", "Text")}
            <div className="brick-setting">
              <span>Pfad</span>
              <span className="brick-setting-folder">
                <input aria-label="Pfad" value={draft.target} onChange={(event) => set("target")(event.target.value)} />
                <button type="button" onClick={() => onSelectInternal(set("target"))}>Internes Ziel auswählen</button>
              </span>
            </div>
            <label className="brick-setting">
              <span>Ziel</span>
              <select value={draft.window} onChange={(event) => set("window")(event.target.value)}>
                {windows.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {field("parameters", "Parameter")}
            {field("anchor", "Anker")}
            {field("title", "Titel")}
          </>
        ) : (
          <>
            {field("accesskey", "Zugriffstaste")}
            {field("rel", "Relation")}
            {field("tabindex", "Tabindex")}
            {field("class", "Klasse")}
          </>
        )}
        <div className="brick-settings-actions">
          <button type="button" onClick={() => onApply({ ...emptyLink })}>Leer</button>
          <button type="button" onClick={onClose}>Abbrechen</button>
          <button type="button" onClick={() => onApply({ ...draft, target: draft.target.trim() })}>Speichern</button>
        </div>
      </div>
    </div>
  );
}