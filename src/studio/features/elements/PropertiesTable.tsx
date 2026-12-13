// PropertiesTable: one shared inline-editable grid for element
// properties and predefined property definitions (editor-style).
// The same columns, editors and row actions render in both places:
// name/key (definitions only), type, value, inheritable, plus
// definition-only description and element-types cells. Rows carry
// local drafts committed with save-on-blur / explicit toggles; the
// element footer (defined picker + custom row) and the definition
// add-row live in the callers and render through the same styling.
import { useT } from "../../i18n";
import { useEffect, useState, type ReactNode } from "react";

import type { ElementProperty, PredefinedProperty } from "../../../api/elements";
import { Icon } from "../../ui/Icon";
import { PropertyValueEditor, propertyTypeLabelKey } from "./PropertyValueEditor";
import { sanitizePropertyKey } from "./propertyKey";
import { useToastStore } from "../../ui/toastStore";

export const PROPERTY_TYPES = ["text", "int", "bool", "select", "document", "asset", "object"] as const;

export const ELEMENT_KINDS = ["document", "asset", "object"] as const;

export type PropertiesTableKind = "definitions" | "element";

export interface PropertiesTableProps {
  mode: PropertiesTableKind;
  definitions?: PredefinedProperty[];
  properties?: ElementProperty[];
  busy?: boolean;
  /** definitions mode: persist one definition (create when id is 0). */
  onSaveDefinition?: (definition: PredefinedProperty) => Promise<unknown>;
  onRemoveDefinition?: (definition: PredefinedProperty) => Promise<void>;
  /** element mode: persist/remove one element property. */
  onSaveProperty?: (property: ElementProperty) => Promise<void>;
  onRemoveProperty?: (key: string) => Promise<void>;
  /** rendered below the table (element picker / custom row). */
  footer?: ReactNode;
  /** definitions mode: extra row appended inside the table body. */
  addRow?: ReactNode;
  emptyLabel?: string;
}

interface DefinitionDraft {
  name: string;
  key: string;
  type: string;
  data: string;
  description: string;
  inheritable: boolean;
  element_types: string[];
}

// propertyTypeIcon maps a property type to its ReferenceCMS-style
// material icon (shown instead of the type name in the element
// grid; the title carries the translated label).
export function propertyTypeIcon(type: string): string {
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

function kindLabelKey(kind: string): string {
  if (kind === "document") return "properties.for_documents";
  if (kind === "asset") return "properties.for_assets";
  return "properties.for_objects";
}

function formatBool(value: string, yes: string, no: string): string {
  if (value === "true") return yes;
  if (value === "false") return no;
  return value || "—";
}

export function PropertiesTable({
  mode,
  definitions = [],
  properties = [],
  busy = false,
  onSaveDefinition,
  onRemoveDefinition,
  onSaveProperty,
  onRemoveProperty,
  footer,
  addRow,
  emptyLabel,
}: PropertiesTableProps) {
  const t = useT();
  const pushToast = useToastStore((state) => state.push);
  const [drafts, setDrafts] = useState<Record<number, DefinitionDraft>>({});
  const [savingID, setSavingID] = useState<number | null>(null);

  // Fresh server rows replace local drafts (e.g. after a reload).
  useEffect(() => {
    setDrafts({});
  }, [definitions]);

  const draftFor = (definition: PredefinedProperty): DefinitionDraft =>
    drafts[definition.id] ?? {
      name: definition.name,
      key: definition.key,
      type: definition.type,
      data: definition.data,
      description: definition.description,
      inheritable: definition.inheritable,
      element_types: definition.element_types,
    };

  const patchDraft = (definition: PredefinedProperty, patch: Partial<DefinitionDraft>) => {
    setDrafts((current) => ({ ...current, [definition.id]: { ...draftFor(definition), ...patch } }));
  };

  const commitDefinition = async (definition: PredefinedProperty, patch?: Partial<DefinitionDraft>) => {
    if (!onSaveDefinition) return;
    const merged: DefinitionDraft = { ...draftFor(definition), ...patch };
    const next: PredefinedProperty = { ...definition, ...merged, key: sanitizePropertyKey(merged.key) };
    if (savingID !== null) return;
    setSavingID(definition.id);
    try {
      await onSaveDefinition(next);
      pushToast(t("properties.saved"), "success");
    } catch {
      // The caller surfaces the error; reload restores server state.
    } finally {
      setSavingID(null);
    }
  };

  const toggleKind = (definition: PredefinedProperty, kind: string) => {
    const current = draftFor(definition).element_types;
    const nextKinds = current.includes(kind)
      ? current.filter((candidate) => candidate !== kind)
      : [...current, kind];
    patchDraft(definition, { element_types: nextKinds });
    void commitDefinition(definition, { element_types: nextKinds });
  };

  const definitionByKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const ownProperties = properties.filter((property) => !property.inherited);
  const inheritedProperties = properties.filter((property) => property.inherited);
  const isDefinitionMode = mode === "definitions";
  const showEmpty = (isDefinitionMode ? definitions.length === 0 : properties.length === 0) && !addRow;

  return (
    <div className="properties-table-wrap">
      {!isDefinitionMode && <h4 className="properties-section-title">{t("extras.properties_own")}</h4>}
      <table className="properties-table">
        <thead>
          <tr>
            {isDefinitionMode ? (
              <>
                <th>{t("common.name")}</th>
                <th>{"Key"}</th>
                <th>{t("common.type")}</th>
                <th>{t("properties.value")}</th>
                <th>{t("properties.inheritable")}</th>
                <th>{t("properties.description")}</th>
                <th>{t("properties.for_elements")}</th>
              </>
            ) : (
              <>
                <th className="properties-type-cell">{t("common.type")}</th>
                <th>{t("extras.property_key")}</th>
                <th>{t("common.name")}</th>
                <th>{t("properties.description")}</th>
                <th>{t("properties.value")}</th>
                <th>{t("properties.inheritable")}</th>
              </>
            )}
            <th><span className="sr-only">{t("common.delete")}</span></th>
          </tr>
        </thead>
        <tbody>
          {addRow}
          {isDefinitionMode
            ? definitions.map((definition) => {
                const draft = draftFor(definition);
                const rowBusy = busy || savingID === definition.id;
                return (
                  <tr key={definition.id} className={savingID === definition.id ? "is-saving" : ""}>
                    <td>
                      <input
                        value={draft.name}
                        disabled={rowBusy}
                        aria-label={t("common.name")}
                        onChange={(event) => patchDraft(definition, { name: event.target.value })}
                        onBlur={() => {
                          if (draft.name.trim() && draft.name !== definition.name) void commitDefinition(definition);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        value={draft.key}
                        disabled={rowBusy}
                        aria-label={t("properties.key_label")}
                        title={t("properties.key_hint")}
                        onChange={(event) => patchDraft(definition, { key: sanitizePropertyKey(event.target.value) })}
                        onBlur={() => {
                          const clean = sanitizePropertyKey(draft.key);
                          if (clean && clean !== definition.key) void commitDefinition(definition, { key: clean });
                        }}
                      />
                    </td>
                    <td>
                      <select
                        value={draft.type}
                        disabled={rowBusy}
                        aria-label={t("common.type")}
                        onChange={(event) => {
                          const type = event.target.value;
                          patchDraft(definition, { type, data: "" });
                          void commitDefinition(definition, { type, data: "" });
                        }}
                      >
                        {PROPERTY_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {t(propertyTypeLabelKey(type))}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <PropertyValueEditor
                        type={draft.type}
                        value={draft.data}
                        disabled={rowBusy}
                        placeholder={t("extras.property_value_empty")}
                        ariaLabel={t("properties.default_value")}
                        onChange={(value) => {
                          patchDraft(definition, { data: value });
                          void commitDefinition(definition, { data: value });
                        }}
                      />
                    </td>
                    <td>
                      <InheritableToggle
                        checked={draft.inheritable}
                        disabled={rowBusy}
                        label={t("properties.inheritable_hint")}
                        onChange={(checked) => {
                          patchDraft(definition, { inheritable: checked });
                          void commitDefinition(definition, { inheritable: checked });
                        }}
                      />
                    </td>
                    <td>
                      <input
                        value={draft.description}
                        disabled={rowBusy}
                        placeholder={t("properties.description")}
                        aria-label={t("properties.description")}
                        onChange={(event) => patchDraft(definition, { description: event.target.value })}
                        onBlur={() => {
                          if (draft.description !== definition.description) void commitDefinition(definition);
                        }}
                      />
                    </td>
                    <td>
                      <span className="properties-kinds">
                        {ELEMENT_KINDS.map((kind) => {
                          const active = draft.element_types.includes(kind);
                          return (
                            <button
                              key={kind}
                              type="button"
                              className={`predefined-badge properties-kind-toggle${active ? " is-on" : ""}`}
                              disabled={rowBusy}
                              aria-pressed={active}
                              title={t(kindLabelKey(kind))}
                              onClick={() => toggleKind(definition, kind)}
                            >
                              {t(kindLabelKey(kind))}
                            </button>
                          );
                        })}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="extras-remove"
                        disabled={rowBusy}
                        aria-label={t("properties.delete_row", { name: definition.name })}
                        onClick={() => void onRemoveDefinition?.(definition)}
                      >
                        <Icon name="delete" aria-hidden />
                      </button>
                    </td>
                  </tr>
                );
              })
            : ownProperties.map((property) => (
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
                      onChange={(value) => void onSaveProperty?.({ ...property, data: value })}
                    />
                  </td>
                  <td>
                    <InheritableToggle
                      checked={property.inheritable}
                      disabled={busy}
                      label={t("extras.inherit_toggle")}
                      onChange={(checked) => void onSaveProperty?.({ ...property, inheritable: checked })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="extras-remove"
                      disabled={busy}
                      aria-label={t("extras.property_remove", { key: property.key })}
                      onClick={() => void onRemoveProperty?.(property.key)}
                    >
                      <Icon name="delete" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
          {showEmpty && (
            <tr>
              <td colSpan={isDefinitionMode ? 8 : 5}>{emptyLabel ?? t("properties.none_yet")}</td>
            </tr>
          )}
        </tbody>
      </table>
      {!isDefinitionMode && inheritedProperties.length > 0 && (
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
      {footer}
    </div>
  );
}


// InheritedValue renders a read-only inherited value like ReferenceCMS:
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
  return (
    <label className={`extras-inherit-toggle${checked ? " is-on" : ""}`} title={label} aria-label={label}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <Icon name="arrow_downward" aria-hidden />
    </label>
  );
}
