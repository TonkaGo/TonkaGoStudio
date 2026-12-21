import { StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
// PropertyValueEditor: the type-correct value input shared by the
// element properties panel and the predefined definitions form
// (editor-style). Values travel as strings on the wire: bool is
// true/false, int numeric, relations an element id, select a single
// value; empty clears the value.
import { useT } from "../../i18n";
import { ReferenceInput } from "../../ui/ReferenceInput";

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
        <StudioSelect
          className="extras-property-value"
          value={boolValue}
          disabled={disabled}
          ariaLabel={ariaLabel}
          onChange={onChange}
          options={[
            { value: "", label: t("extras.property_value_empty") },
            { value: "true", label: t("extras.value_yes") },
            { value: "false", label: t("extras.value_no") },
          ]}
        />
      );
    }
    case "int":
      return (
        <StudioInput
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
      // The global ReferenceInput: IDs stored, paths shown, tree
 // drag & drop and picker in one editor-style field.
      return <ReferenceInput fixedKind={type} multiple={false} value={value} disabled={disabled} ariaLabel={ariaLabel} onChange={onChange} />;
    default:
      return (
        <StudioInput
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
