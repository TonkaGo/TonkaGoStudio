// PropertiesTable: the properties of one element as an inline-editable
// table, own ones first, inherited ones read-only below. The caller
// renders the picker for predefined and custom properties.
import { useT } from "../../i18n";
import type { ElementProperty, PredefinedProperty } from "../../../api/elements";
import { Icon } from "../../ui/Icon";
import { PropertyValueEditor, propertyTypeLabelKey } from "./PropertyValueEditor";
import { StudioSwitch } from "../../ui/StudioFormElements";

export const PROPERTY_TYPES = ["text", "int", "bool", "select", "document", "asset", "object"] as const;

export interface PropertiesTableProps {
  properties: ElementProperty[];
  /** Names and descriptions of predefined properties. */
  definitions?: PredefinedProperty[];
  busy?: boolean;
  onSaveProperty: (property: ElementProperty) => Promise<void>;
  onRemoveProperty: (key: string) => Promise<void>;
  emptyLabel: string;
}

// propertyTypeIcon maps a property type to its editor-style
// material icon (shown instead of the type name in the element
// grid; the title carries the translated label).
function propertyTypeIcon(type: string): string {
  switch (type) {
    case "int":
      return "123";
    case "bool":
      return "check_box";
    case "select":
      return "checklist";
    case "document":
      return "description";
    case "asset":
      return "image";
    case "object":
      return "category";
    default:
      return "text_fields";
  }
}

function formatBool(value: string, yes: string, no: string): string {
  if (value === "true") return yes;
  if (value === "false") return no;
  return value || "—";
}

export function PropertiesTable({ properties, definitions = [], busy = false, onSaveProperty, onRemoveProperty, emptyLabel }: PropertiesTableProps) {
  const t = useT();
  const definitionByKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const ownProperties = properties.filter((property) => !property.inherited);
  const inheritedProperties = properties.filter((property) => property.inherited);

  return (
    <div className="properties-table-wrap">
      <h4 className="properties-section-title">{t("extras.properties_own")}</h4>
      <table className="properties-table">
        <thead>
          <tr>
            <th className="properties-type-cell">{t("common.type")}</th>
            <th>{t("extras.property_key")}</th>
            <th>{t("common.name")}</th>
            <th>{t("properties.description")}</th>
            <th>{t("properties.value")}</th>
            <th>{t("properties.inheritable")}</th>
            <th><span className="sr-only">{t("common.delete")}</span></th>
          </tr>
        </thead>
        <tbody>
          {ownProperties.map((property) => (
            <tr key={property.key}>
              <td className="properties-type-cell" title={t(propertyTypeLabelKey(property.type))}>
                <Icon name={propertyTypeIcon(property.type)} aria-hidden />
              </td>
              <td>
                <span className="extras-key">{property.key}</span>
              </td>
              <td><span className="extras-name">{definitionByKey.get(property.key)?.name ?? property.key}</span></td>
              <td><span className="extras-desc">{definitionByKey.get(property.key)?.description ?? ""}</span></td>
              <td>
                <PropertyValueEditor
                  type={property.type}
                  value={property.data}
                  disabled={busy}
                  ariaLabel={t("extras.property_value")}
                  onChange={(value) => void onSaveProperty({ ...property, data: value })}
                />
              </td>
              <td>
                <InheritableToggle
                  checked={property.inheritable}
                  disabled={busy}
                  label={t("extras.inherit_toggle")}
                  onChange={(checked) => void onSaveProperty({ ...property, inheritable: checked })}
                />
              </td>
              <td>
                <button
                  type="button"
                  className="extras-remove"
                  disabled={busy}
                  aria-label={t("extras.property_remove", { key: property.key })}
                  onClick={() => void onRemoveProperty(property.key)}
                >
                  <Icon name="delete" aria-hidden />
                </button>
              </td>
            </tr>
          ))}
          {properties.length === 0 && (
            <tr>
              <td colSpan={7}>{emptyLabel}</td>
            </tr>
          )}
        </tbody>
      </table>
      {inheritedProperties.length > 0 && (
        <div className="properties-inherited-section">
          <h4 className="properties-section-title">{t("extras.inherited_properties")}</h4>
          <table className="properties-table properties-table-inherited">
            <thead>
              <tr>
                <th className="properties-type-cell">{t("common.type")}</th>
                <th>{t("extras.property_key")}</th>
                <th>{t("common.name")}</th>
                <th>{t("properties.description")}</th>
                <th>{t("properties.value")}</th>
                <th>{t("properties.inheritable")}</th>
                <th><span className="sr-only">{t("common.delete")}</span></th>
              </tr>
            </thead>
            <tbody>
              {inheritedProperties.map((property) => (
                <tr key={property.key} className="is-inherited">
                  <td className="properties-type-cell" title={t(propertyTypeLabelKey(property.type))}>
                    <Icon name={propertyTypeIcon(property.type)} aria-hidden />
                  </td>
                  <td>
                    <span className="extras-key">
                      {property.key}
                      <span title={t("extras.inherited_from", { path: property.source_path ?? "" })} aria-label={t("extras.inherited_from", { path: property.source_path ?? "" })}>
                        <Icon name="north_west" aria-hidden />
                      </span>
                    </span>
                  </td>
                  <td><span className="extras-name">{definitionByKey.get(property.key)?.name ?? property.key}</span></td>
                  <td><span className="extras-desc">{definitionByKey.get(property.key)?.description ?? ""}</span></td>
                  <td>
                    <InheritedValue property={property} definitions={definitions} />
                  </td>
                  <td>
                    <span className="properties-inherited-check" title={t("extras.inherited_from", { path: property.source_path ?? "" })}>
                      <Icon name={property.inheritable ? "check" : "remove"} aria-hidden />
                    </span>
                  </td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


// InheritedValue renders a read-only inherited value like the editor:
// reference types show the resolved path as a chip (id fallback),
// bool as Ja/Nein, everything else as plain text; the source path
// rides along as a muted suffix.
function InheritedValue({ property, definitions }: { property: ElementProperty; definitions: PredefinedProperty[] }) {
  const t = useT();
  void definitions;
  if (property.type === "bool") {
    return <span className="extras-value">{formatBool(property.data, t("extras.value_yes"), t("extras.value_no"))}</span>;
  }
  if ((property.type === "asset" || property.type === "document" || property.type === "object") && property.data) {
    return (
      <span className="extras-value-chip" title={property.source_path ? t("extras.inherited_from", { path: property.source_path }) : undefined}>
        {property.data}
        {property.source_path && <span className="extras-source"> · {property.source_path}</span>}
      </span>
    );
  }
  return (
    <span className="extras-value">
      {property.data || "—"}
      {property.source_path && <span className="extras-source"> · {property.source_path}</span>}
    </span>
  );
}

function InheritableToggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  // The global StudioSwitch (pill) keeps every boolean control in
  // the studio visually identical and perfectly centered.
  return (
    <StudioSwitch checked={checked} disabled={disabled} ariaLabel={label} onChange={onChange} />
  );
}
