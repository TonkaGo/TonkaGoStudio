import { useT } from "../../i18n";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
import { hasNumberRules, hasTextRules, type EditableRules } from "./fieldRules";

// Rules and the completeness flag of one field in the class editor.
export function FieldRulesInputs({ type, required, rules, onPatch, countable }: {
  type: string;
  required: boolean;
  rules: EditableRules;
  onPatch: (patch: Partial<EditableRules>) => void;
  countable: boolean;
}) {
  const t = useT();
  const limit = (key: "min" | "max" | "min_length" | "max_length", label: string) => (
    <label>
      {label}
      <StudioInput
        type="number"
        step={key === "min" || key === "max" ? "any" : 1}
        min={key === "min" || key === "max" ? undefined : 0}
        value={rules[key] ?? ""}
        onChange={(event) => onPatch({ [key]: event.target.value })}
      />
    </label>
  );
  return (
    <>
      {countable && (
        <label className="class-layout-check" title={t("schema.completeness_hint")}>
          <StudioCheckbox
            checked={required || !!rules.completeness}
            disabled={required}
            onChange={(event) => onPatch({ completeness: event.target.checked })}
          />
          {t("schema.completeness")}
        </label>
      )}
      {hasNumberRules(type) && (
        <div className="class-layout-rules">
          {limit("min", t("schema.rule_min"))}
          {limit("max", t("schema.rule_max"))}
        </div>
      )}
      {hasTextRules(type) && (
        <>
          <div className="class-layout-rules">
            {limit("min_length", t("schema.rule_min_length"))}
            {limit("max_length", t("schema.rule_max_length"))}
          </div>
          <label>
            {t("schema.rule_pattern")}
            <StudioInput
              value={rules.pattern ?? ""}
              maxLength={200}
              placeholder="[A-Z]{2}-[0-9]+"
              spellCheck={false}
              onChange={(event) => onPatch({ pattern: event.target.value })}
            />
            <span className="hint">{t("schema.rule_pattern_hint")}</span>
          </label>
        </>
      )}
      {(hasNumberRules(type) || hasTextRules(type)) && <p className="hint">{t("schema.rules_hint")}</p>}
    </>
  );
}
