// Field conditions of the object filter: one row per condition, all of
// them must match.
import type { GridCondition } from "../../../api/gridFilters";
import type { Language } from "../../../api/languages";
import type { ClassField } from "../../../api/types";
import { useT } from "../../i18n";
import { conditionKind, conditionOps, filterableFields, MAX_CONDITIONS, needsValue, newCondition } from "../../shared/gridFilters";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { StudioButton } from "../../ui/StudioButton";
import { StudioSelect } from "../../ui/StudioSelect";
import { StudioInput } from "../../ui/StudioFormElements";

interface ConditionListProps {
  fields: ClassField[];
  languages: Language[];
  language: string;
  conditions: GridCondition[];
  onChange: (conditions: GridCondition[]) => void;
}

export function ConditionList({ fields, languages, language, conditions, onChange }: ConditionListProps) {
  const t = useT();
  const usable = filterableFields(fields);
  const update = (index: number, next: GridCondition) => onChange(conditions.map((condition, at) => (at === index ? next : condition)));

  const valueInput = (field: ClassField, condition: GridCondition, index: number) => {
    const change = (value: string) => update(index, { ...condition, value });
    const kind = conditionKind(field);
    const options = kind === "bool"
      ? [{ value: "true", label: t("grid.value_yes") }, { value: "false", label: t("grid.value_no") }]
      : !field.options_provider && condition.op !== "contains" || kind === "list"
        ? (field.options ?? []).map((option) => ({ value: option, label: option }))
        : [];
    if (options.length > 0) {
      return <StudioSelect value={condition.value ?? ""} ariaLabel={t("grid.condition_value")} options={options} onChange={change} />;
    }
    if (kind === "date") {
      return <DateTimePicker value={condition.value ?? ""} ariaLabel={t("grid.condition_value")} onChange={(value) => change(value ?? "")} />;
    }
    return (
      <StudioInput
        type={kind === "number" ? "number" : "text"}
        step="any"
        maxLength={200}
        aria-label={t("grid.condition_value")}
        value={condition.value ?? ""}
        onChange={(event) => change(event.target.value)}
      />
    );
  };

  return (
    <div className="grid-filter-conditions">
      {conditions.map((condition, index) => {
        const field = usable.find((candidate) => candidate.name === condition.field);
        return (
          <div className="grid-filter-row" key={index}>
            <StudioSelect
              value={condition.field}
              ariaLabel={t("grid.condition_field")}
              searchable
              options={usable.map((candidate) => ({ value: candidate.name, label: candidate.title || candidate.name.replace(/_/g, " ") }))}
              onChange={(name) => {
                const next = usable.find((candidate) => candidate.name === name);
                if (next) update(index, newCondition(next, language));
              }}
            />
            {field && (
              <StudioSelect
                value={condition.op}
                ariaLabel={t("grid.condition_op")}
                options={conditionOps(field).map((op) => ({ value: op, label: t(`grid.op_${op}` as Parameters<typeof t>[0]) }))}
                onChange={(op) => update(index, { ...condition, op })}
              />
            )}
            {field && needsValue(condition.op) && valueInput(field, condition, index)}
            {field?.localized && languages.length > 1 && (
              <StudioSelect
                value={condition.language ?? language}
                ariaLabel={t("grid.language")}
                options={languages.map((candidate) => ({ value: candidate.code, label: candidate.name || candidate.code }))}
                onChange={(code) => update(index, { ...condition, language: code })}
              />
            )}
            <StudioButton
              icon="close"
              variant="icon-button"
              title={t("common.remove")}
              aria-label={t("common.remove")}
              onClick={() => onChange(conditions.filter((_, at) => at !== index))}
            />
          </div>
        );
      })}
      <StudioButton
        icon="add"
        variant="ghost"
        disabled={usable.length === 0 || conditions.length >= MAX_CONDITIONS}
        onClick={() => onChange([...conditions, newCondition(usable[0], language)])}
      >
        {t("grid.condition_add")}
      </StudioButton>
    </div>
  );
}
