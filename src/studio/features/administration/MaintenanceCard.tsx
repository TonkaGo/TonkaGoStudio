// Maintenance card of the system settings: locks one website or all of them
// for visitors. It takes effect with the save button of the page.
import { useState } from "react";

import type { Language } from "../../../api/languages";
import { useT } from "../../i18n";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { Icon } from "../../ui/Icon";
import { StudioInput, StudioSwitch, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { localDateTimeValue } from "../documents/scheduledBlock";
import { initialScope, type MaintenanceRow, type MaintenanceText } from "./maintenanceStore";

export function MaintenanceCard({ rows, languages, onChange }: {
  rows: MaintenanceRow[];
  languages: Language[];
  onChange: (row: MaintenanceRow) => void;
}) {
  const t = useT();
  const editable = rows.filter((row) => row.editable);
  const [scope, setScope] = useState(() => initialScope(rows));
  const [language, setLanguage] = useState("");
  const row = editable.find((candidate) => candidate.site_id === scope) ?? editable[0];
  if (!row) return null;
  const nameOf = (entry: MaintenanceRow) => (entry.site_id === 0 ? t("maintenance.all_sites") : entry.name);
  const active = languages.filter((entry) => entry.active);
  const code = language || active.find((entry) => entry.is_default)?.code || active[0]?.code || "";
  const text = row.texts[code] ?? { title: "", text: "" };
  const patchText = (change: Partial<MaintenanceText>) => {
    const next = { ...text, ...change };
    const texts = { ...row.texts, [code]: next };
    if (!next.title && !next.text) delete texts[code];
    onChange({ ...row, texts });
  };
  return (
    <section className="studio-card maintenance-card" id="maintenance">
      <header><Icon name="construction" aria-hidden /><h4>{t("maintenance.title")}</h4></header>
      {editable.length > 1 && (
        <label className="studio-field">
          <span className="studio-field-label">{t("maintenance.site")}</span>
          <StudioSelect value={String(row.site_id)} ariaLabel={t("maintenance.site")} onChange={(value) => setScope(Number(value))}
            options={editable.map((entry) => ({ value: String(entry.site_id), label: entry.enabled ? `${nameOf(entry)} (${t("maintenance.locked")})` : nameOf(entry) }))} />
        </label>
      )}
      <div className="studio-setting">
        <div>
          <strong>{t("maintenance.lock")}</strong>
          <p className="hint">{t("maintenance.lock_hint")}</p>
        </div>
        <StudioSwitch checked={row.enabled} ariaLabel={t("maintenance.lock")} onChange={(enabled) => onChange({ ...row, enabled })} />
      </div>
      <div className="studio-field">
        <span className="studio-field-label">{t("maintenance.until")}</span>
        <DateTimePicker mode="datetime" value={localDateTimeValue(row.until ?? undefined)} ariaLabel={t("maintenance.until")}
          onChange={(value) => onChange({ ...row, until: value ? new Date(value).toISOString() : null })} />
      </div>
      <p className="hint">{t("maintenance.until_hint")}</p>
      {active.length > 1 && (
        <label className="studio-field">
          <span className="studio-field-label">{t("maintenance.language")}</span>
          <StudioSelect value={code} ariaLabel={t("maintenance.language")} onChange={setLanguage}
            options={active.map((entry) => ({ value: entry.code, label: entry.name }))} />
        </label>
      )}
      <label className="studio-field">
        <span className="studio-field-label">{t("maintenance.page_title")}</span>
        <StudioInput value={text.title} maxLength={150} onChange={(event) => patchText({ title: event.target.value })} />
      </label>
      <label className="studio-field">
        <span className="studio-field-label">{t("maintenance.page_text")}</span>
        <StudioTextarea rows={3} value={text.text} maxLength={2000} onChange={(event) => patchText({ text: event.target.value })} />
      </label>
      <p className="hint">{t("maintenance.text_hint")}</p>
    </section>
  );
}
