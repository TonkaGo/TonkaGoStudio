// Bulk edit of the selected grid rows: one change for all of them. The
// server checks every element like a single edit and reports each failure.
import { useState } from "react";

import { bulkEdit, type BulkChange, type FilterGrid } from "../../api/gridFilters";
import type { Language } from "../../api/languages";
import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { failureSummary } from "../shared/gridBatch";
import { messageOf } from "../shared/messages";
import { DateTimePicker } from "./DateTimePicker";
import { Modal } from "./Modal";
import { StudioButton } from "./StudioButton";
import { StudioSelect } from "./StudioSelect";
import { TagSelect } from "./TagSelect";
import { pushErrorToast, useToastStore } from "./toastStore";

export interface BulkField {
  name: string;
  label: string;
  type: "input" | "textarea" | "number" | "checkbox" | "select" | "date";
  localized?: boolean;
  options?: string[];
}

interface BulkEditDialogProps {
  grid: FilterGrid;
  ids: number[];
  fields: BulkField[];
  languages: Language[];
  language: string;
  /** Shown when no field can be set, for example without a class. */
  fieldsHint?: string;
  onClose: () => void;
  onDone: () => void;
}

// Small requests keep the progress moving and stay below proxy timeouts.
const CHUNK = 20;

export function BulkEditDialog({ grid, ids, fields, languages, language: initialLanguage, fieldsHint, onClose, onDone }: BulkEditDialogProps) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken) ?? "";
  const [action, setAction] = useState<BulkChange["action"]>(fields.length > 0 ? "set" : "add_tag");
  const [fieldName, setFieldName] = useState(fields[0]?.name ?? "");
  const [language, setLanguage] = useState(initialLanguage);
  const [value, setValue] = useState("");
  const [tag, setTag] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null;
  const field = fields.find((candidate) => candidate.name === fieldName);

  const change = (): BulkChange | null => {
    if (action === "publish" || action === "unpublish") return { action };
    if (action === "add_tag" || action === "remove_tag") return tag ? { action, tag_id: tag } : null;
    if (!field) return null;
    const stored = field.type === "checkbox" ? value === "true" : field.type === "number" ? (value === "" ? null : Number(value)) : value;
    return { action, field: field.name, value: stored, ...(field.localized ? { language } : {}) };
  };
  const next = change();

  const run = async () => {
    if (!next) return;
    const failures: { id: number; message: string }[] = [];
    let done = 0;
    try {
      for (let start = 0; start < ids.length; start += CHUNK) {
        setProgress(start);
        const result = await bulkEdit(csrfToken, grid, ids.slice(start, start + CHUNK), next);
        done += result.done;
        failures.push(...result.failures);
      }
      if (failures.length > 0) {
        pushErrorToast(t("grid.bulk_failures", { count: failures.length, total: ids.length, summary: failureSummary(failures) }));
      } else {
        useToastStore.getState().push(t("grid.bulk_done", { count: done }), "success");
      }
    } catch (error) {
      pushErrorToast(messageOf(error));
    }
    setProgress(null);
    onDone();
  };

  const input = field && (field.type === "checkbox" || (field.type === "select" && field.options)) ? (
    <StudioSelect
      value={value}
      ariaLabel={t("grid.bulk_value")}
      options={field.type === "checkbox"
        ? [{ value: "true", label: t("grid.value_yes") }, { value: "false", label: t("grid.value_no") }]
        : [{ value: "", label: "—" }, ...(field.options ?? []).map((option) => ({ value: option, label: option }))]}
      onChange={setValue}
    />
  ) : field?.type === "date" ? (
    <DateTimePicker value={value} ariaLabel={t("grid.bulk_value")} onChange={(date) => setValue(date ?? "")} />
  ) : field?.type === "textarea" ? (
    <textarea rows={4} aria-label={t("grid.bulk_value")} value={value} onChange={(event) => setValue(event.target.value)} />
  ) : (
    <input type={field?.type === "number" ? "number" : "text"} step="any" aria-label={t("grid.bulk_value")} value={value} onChange={(event) => setValue(event.target.value)} />
  );

  return (
    <Modal
      title={t("grid.bulk_title")}
      subtitle={t("grid.bulk_subtitle", { count: ids.length })}
      icon="edit_note"
      onClose={onClose}
      closeDisabled={busy}
      dismissOnBackdrop={!busy}
      footer={(
        <>
          <button type="button" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <StudioButton variant="primary" busy={busy} busyLabel={`${progress ?? 0}/${ids.length}`} disabled={!next} onClick={() => void run()}>
            {t("grid.bulk_run", { count: ids.length })}
          </StudioButton>
        </>
      )}
    >
      <div className="modal-form grid-bulk">
        <div className="field">
          <span>{t("grid.bulk_action")}</span>
          <StudioSelect
            value={action}
            ariaLabel={t("grid.bulk_action")}
            disabled={busy}
            options={[
              { value: "set", label: t("grid.bulk_set"), disabled: fields.length === 0 },
              { value: "add_tag", label: t("grid.bulk_add_tag") },
              { value: "remove_tag", label: t("grid.bulk_remove_tag") },
              ...(grid === "object" ? [
                { value: "publish", label: t("grid.bulk_publish") },
                { value: "unpublish", label: t("grid.bulk_unpublish") },
              ] : []),
            ]}
            onChange={(chosen) => setAction(chosen as BulkChange["action"])}
          />
        </div>
        {fields.length === 0 && fieldsHint && <p className="hint">{fieldsHint}</p>}
        {action === "set" && (
          <>
            <div className="field">
              <span>{t("grid.condition_field")}</span>
              <StudioSelect
                value={fieldName}
                ariaLabel={t("grid.condition_field")}
                searchable
                disabled={busy}
                options={fields.map((candidate) => ({ value: candidate.name, label: candidate.label }))}
                onChange={(name) => {
                  setFieldName(name);
                  setValue(fields.find((candidate) => candidate.name === name)?.type === "checkbox" ? "true" : "");
                }}
              />
            </div>
            {field?.localized && languages.length > 1 && (
              <div className="field">
                <span>{t("grid.language")}</span>
                <StudioSelect
                  value={language}
                  ariaLabel={t("grid.language")}
                  disabled={busy}
                  options={languages.map((candidate) => ({ value: candidate.code, label: candidate.name || candidate.code }))}
                  onChange={setLanguage}
                />
              </div>
            )}
            <div className="field">
              <span>{t("grid.bulk_value")}</span>
              {input}
            </div>
            <p className="hint">{t("grid.bulk_empty_hint")}</p>
          </>
        )}
        {(action === "add_tag" || action === "remove_tag") && (
          <div className="field">
            <span>{t("grid.tag")}</span>
            <TagSelect value={tag} emptyLabel="—" ariaLabel={t("grid.tag")} onChange={setTag} />
          </div>
        )}
      </div>
    </Modal>
  );
}
