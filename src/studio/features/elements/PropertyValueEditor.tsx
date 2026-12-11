// PropertyValueEditor: the type-correct value input shared by the
// element properties panel and the predefined definitions form
// (editor-style). Values travel as strings on the wire: bool is
// true/false, int numeric, relations an element id, select a single
// value; empty clears the value.
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";

interface Props {
  type: string;
  value: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  onChange: (value: string) => void;
}

export function PropertyValueEditor({ type, value, disabled, placeholder, ariaLabel, onChange }: Props) {
  const t = useT();
  switch (type) {
    case "bool": {
      const boolValue = value === "true" ? "true" : value === "false" ? "false" : "";
      return (
        <select
          className="extras-property-value"
          value={boolValue}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{t("extras.property_value_empty")}</option>
          <option value="true">{t("extras.value_yes")}</option>
          <option value="false">{t("extras.value_no")}</option>
        </select>
      );
    }
    case "int":
      return (
        <input
          className="extras-property-value"
          type="number"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "document":
    case "asset":
    case "object":
      return (
        <span className="extras-property-value extras-property-reference">
          <Icon name="link" aria-hidden />
          <input
            type="number"
            min={1}
            value={value}
            placeholder={placeholder ?? t("extras.property_reference_id", {
              kind: type === "document" ? t("properties.type_document") : type === "asset" ? t("properties.type_asset") : t("properties.type_object"),
            })}
            disabled={disabled}
            aria-label={ariaLabel}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
      );
    default:
      return (
        <input
          className="extras-property-value"
          type="text"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }
}

export function propertyTypeLabelKey(type: string): string {
  switch (type) {
    case "int":
      return "properties.type_number";
    case "bool":
      return "properties.type_yesno";
    case "select":
      return "properties.type_select";
    case "document":
      return "properties.type_document";
    case "asset":
      return "properties.type_asset";
    case "object":
      return "properties.type_object";
    default:
      return "properties.type_text";
  }
}
