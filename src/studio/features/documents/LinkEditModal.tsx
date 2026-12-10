import { useT } from "../../i18n";
import { useState } from "react";
import { Modal } from "../../ui/Modal";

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

const windows = (t: (text: string) => string) => [
  { value: "", label: t("link.target_standard") },
  { value: "_blank", label: t("link.target_blank") },
  { value: "_self", label: t("link.target_self") },
  { value: "_parent", label: t("link.target_parent") },
  { value: "_top", label: t("link.target_top") },
];

// LinkEditModal edits a link editable in the ReferenceCMS layout: a "Basis"
// and an "Erweitert" tab; the pencil button in the page preview opens it.
export function LinkEditModal({ values, onSelectInternal, onApply, onClose }: Props) {
  const t = useT();
  const [draft, setDraft] = useState(values);
  const windowOptions = windows(t);
  const [tab, setTab] = useState<"basic" | "advanced">("basic");
  const set = (key: keyof LinkValues) => (value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const field = (key: keyof LinkValues, label: string) => (
    <label className="brick-setting">
      <span>{label}</span>
      <input value={draft[key]} onChange={(event) => set(key)(event.target.value)} />
    </label>
  );

  return (
    <Modal title={t("link.edit_title")} onClose={onClose} className="brick-settings-modal" footer={
      <>
        <button type="button" onClick={() => onApply({ ...emptyLink })}>{t("link.clear")}</button>
        <button type="button" onClick={onClose}>{t("common.cancel")}</button>
        <button type="button" className="primary" onClick={() => onApply({ ...draft, target: draft.target.trim() })}>{t("common.save")}</button>
      </>
    }>
        <div className="section-subnav" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "basic"} onClick={() => setTab("basic")}>{t("link.tab_basic")}</button>
          <button type="button" role="tab" aria-selected={tab === "advanced"} onClick={() => setTab("advanced")}>{t("link.tab_advanced")}</button>
        </div>
        {tab === "basic" ? (
          <>
            {field("label", t("link.text"))}
            <div className="brick-setting">
              <span>{t("common.path")}</span>
              <span className="brick-setting-folder">
                <input aria-label={t("common.path")} value={draft.target} onChange={(event) => set("target")(event.target.value)} />
                <button type="button" onClick={() => onSelectInternal(set("target"))}>{t("link.pick_internal")}</button>
              </span>
            </div>
            <label className="brick-setting">
              <span>{t("link.target")}</span>
              <select value={draft.window} onChange={(event) => set("window")(event.target.value)}>
                {windowOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {field("parameters", t("link.parameters"))}
            {field("anchor", t("link.anchor"))}
            {field("title", t("link.title"))}
          </>
        ) : (
          <>
            {field("accesskey", t("link.accesskey"))}
            {field("rel", t("link.rel"))}
            {field("tabindex", "Tabindex")}
            {field("class", t("link.css_class"))}
          </>
        )}
    </Modal>
  );
}