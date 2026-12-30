// Settings of the selected field of a class.
import { useState } from "react";

import type { FieldType } from "../../../api/endpoints";
import type { Class } from "../../../api/types";
import { t, useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { FieldRulesInputs } from "./FieldRulesInputs";
import type { EditableRules } from "./fieldRules";

export interface EditableField extends EditableRules {
  name: string;
  type: string;
  required: boolean;
  localized: boolean;
  locked: boolean;
  options: string;
  options_provider: string;
  allowed_classes: string;
  allowed: string;
  allowed_asset_types: string;
  allowed_document_types: string;
  title: string;
  title_key: string;
  tooltip: string;
  tooltip_key: string;
  width: string;
  max_items: number;
}

export function typeChangePatch(field: EditableField, type: string, fieldTypes: FieldType[]): Partial<EditableField> {
  const modeOf = (name: string) => {
    if (name === "fieldcollection") return "collections";
    return fieldTypes.find((candidate) => candidate.name === name)?.requires_options ? "options" : null;
  };
  const patch: Partial<EditableField> = { type };
  if (modeOf(field.type) !== modeOf(type)) {
    patch.options = "";
    patch.options_provider = "";
  }
  if (type !== "select" && type !== "multiselect") {
    patch.options_provider = "";
  }
  if (type !== "relation" && type !== "relations") {
    patch.allowed_classes = "";
    patch.allowed_asset_types = "";
    patch.allowed_document_types = "";
  }
  const isRelationType = (name: string) => name === "relation" || name === "relations";
  const restrictionKind = (name: string) => isRelationType(name) ? "relation" : name === "asset" || name === "assets" ? "asset" : "other";
  if (restrictionKind(field.type) !== restrictionKind(type)) {
    patch.allowed = "";
  }
  return patch;
}

export function FieldInspector({
  field,
  fieldTypes,
  classes,
  collectionKeys,
  optionLists = [],
  countable = true,
  onPatch,
  onRemove,
  onPlace,
}: {
  field: EditableField;
  fieldTypes: FieldType[];
  classes: Class[] | null;
  collectionKeys: string[];
  optionLists?: { key: string; title: string }[];
  /** Only class fields count for completeness, not those of a collection. */
  countable?: boolean;
  onPatch: (patch: Partial<EditableField>) => void;
  onRemove: () => void;
  onPlace?: () => void;
}) {
  const t = useT();
  const isRelation = field.type === "relation" || field.type === "relations";
  const isAsset = field.type === "asset" || field.type === "assets";
  const optionsRequired = fieldTypes.find((type) => type.name === field.type)?.requires_options ?? false;
  const optionsLabel = field.type === "fieldcollection" ? t("collections.options_label") : t("schema.select_options");

  return (
    <section className="class-layout-inspector-panel class-layout-field-inspector">
      <header>
        <Icon name="description" />
        <div>
          <h3>{t("schema.field_settings")}</h3>
          <p>{field.name} · {field.type}</p>
        </div>
      </header>
      {onPlace && <button type="button" onClick={onPlace}>{t("schema.insert_layout")}</button>}
      <label>
        {t("schema.field_name")}
        <StudioInput value={field.name} onChange={(event) => onPatch({ name: event.target.value })} />
      </label>
      <label className="class-layout-check">
        <StudioCheckbox checked={field.required} onChange={(event) => onPatch({ required: event.target.checked })} />
        {t("schema.required")}
      </label>
      {field.type !== "newsletterconfirmed" && (
        <label className="class-layout-check" title={t("schema.locked_hint")}>
          <StudioCheckbox checked={field.locked} onChange={(event) => onPatch({ locked: event.target.checked })} />
          {t("schema.locked")}
        </label>
      )}
      <FieldRulesInputs type={field.type} required={field.required} rules={field} countable={countable} onPatch={onPatch} />
      {field.localized && <p className="hint">{t("schema.localized_hint")}</p>}
      {isRelation && (
        <RelationRestrictions field={field} classes={classes} onPatch={onPatch} />
      )}
      {isAsset && (
        <RestrictionSelector
          title={t("schema.allowed_asset_types")}
          options={[["image", t("assets.type_images")], ["document", t("schema.subtype_documents")], ["video", t("assets.type_videos")], ["audio", t("assets.type_audio")], ["other", t("schema.subtype_other_files")]]}
          value={field.allowed}
          onChange={(allowed) => onPatch({ allowed })}
        />
      )}
      {(field.type === "select" || field.type === "multiselect") && (
        <label>
          {t("schema.options_provider")}
          <StudioSelect
            value={field.options_provider}
            onChange={(selectedValue) => onPatch({ options_provider: selectedValue, options: "" })}
            options={[
              { value: "", label: `– ${t("schema.options_provider_static")} –` },
              ...optionLists.map(list => ({ value: list.key, label: `${list.title || list.key} (${list.key})` })),
            ]}
          />
          <span className="hint">{t("schema.options_provider_hint")}</span>
        </label>
      )}
      {field.type === "fieldcollection" ? (
        <fieldset className="class-layout-collection-picker">
          <legend>{optionsLabel}</legend>
          {collectionKeys.length === 0 ? (
            <p className="hint">{t("collections.no_collections")}</p>
          ) : (
            collectionKeys.map((key) => {
              const selected = field.options.split(",").map((entry) => entry.trim()).filter(Boolean);
              return (
                <label key={key} className="class-layout-check">
                  <StudioCheckbox
                    checked={selected.includes(key)}
                    onChange={(event) => {
                      const next = event.target.checked ? [...selected, key] : selected.filter((entry) => entry !== key);
                      onPatch({ options: next.join(", ") });
                    }}
                  />
                  {key}
                </label>
              );
            })
          )}
        </fieldset>
      ) : optionsRequired && !field.options_provider && (
        <label>
          {optionsLabel}
          <StudioInput
            value={field.options}
            placeholder={t("schema.options_placeholder")}
            onChange={(event) => onPatch({ options: event.target.value })}
          />
        </label>
      )}
      {(field.type === "relations" || field.type === "assets") && (
        <label>
          {t("schema.max_items")}
          <StudioInput
            type="number"
            min={0}
            value={field.max_items || ""}
            placeholder={t("schema.max_items_hint")}
            onChange={(event) => onPatch({ max_items: Number(event.target.value) || 0 })}
          />
          <span className="hint">{t("schema.max_items_hint")}</span>
        </label>
      )}
      <datalist id="class-layout-collection-keys">
        {collectionKeys.map((key) => <option key={key} value={key} />)}
      </datalist>
      <label>
        {t("schema.label_fallback")}
        <StudioInput value={field.title} onChange={(event) => onPatch({ title: event.target.value })} />
      </label>
      <label>
        {t("schema.label_key")}
        <StudioInput value={field.title_key} placeholder={t("schema.title_key_example")} onChange={(event) => onPatch({ title_key: event.target.value })} />
      </label>
      <label>
        {t("schema.hint_fallback")}
        <StudioInput value={field.tooltip} onChange={(event) => onPatch({ tooltip: event.target.value })} />
      </label>
      <label>
        {t("schema.hint_key")}
        <StudioInput value={field.tooltip_key} placeholder={t("schema.tooltip_key_example")} onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
      </label>
      <label>
        {t("schema.field_width")}
        <StudioSelect value={field.width} onChange={(selectedValue) => onPatch({ width: selectedValue })}
          options={[
            { value: "", label: t("schema.width_full") },
            { value: "half", label: t("schema.width_half") },
            { value: "third", label: t("schema.width_third") },
          ]}
        />
      </label>
      <StudioButton variant="danger" onClick={onRemove}>{t("schema.delete_field")}</StudioButton>
    </section>
  );
}

const relationKinds = [
  ["object", "properties.for_objects"],
  ["asset", "properties.for_assets"],
  ["document", "schema.kind_pages"],
] as const;

type RelationKind = typeof relationKinds[number][0];

export function updateAllowedKinds(value: string, kind: RelationKind, checked: boolean): string {
  const saved = value.split(",").map((part) => part.trim()).filter(Boolean);
  const selected = saved.length ? saved : relationKinds.map(([key]) => key);
  const next = selected.filter((item) => item !== kind);
  if (checked) next.push(kind);
  if (next.length === 0 || (next.length === relationKinds.length && relationKinds.every(([key]) => next.includes(key)))) {
    return "";
  }
  return next.join(", ");
}

function RelationRestrictions({ field, classes, onPatch }: {
  field: EditableField;
  classes: Class[] | null;
  onPatch: (patch: Partial<EditableField>) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState<RelationKind | null>(null);
  const selected = field.allowed.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-relation-restrictions">
      <legend>{t("schema.allowed_kinds")}</legend>
      <p className="hint">{t("schema.kinds_hint")}</p>
      <p className="hint">{t("schema.existing_refs_hint")}</p>
      {relationKinds.map(([kind, labelKey]) => {
        const label = t(labelKey);
        const allowed = selected.length === 0 || selected.includes(kind);
        const open = expanded === kind;
        return (
          <div className="class-layout-relation-kind" key={kind}>
            <div className="class-layout-relation-kind-heading">
              <StudioCheckbox
                aria-label={t("schema.allow_kind", { label: label })}
                checked={allowed}
                onChange={(event) => {
                  onPatch({ allowed: updateAllowedKinds(field.allowed, kind, event.target.checked) });
                  if (event.target.checked) setExpanded(kind);
                }}
              />
              <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : kind)}>
                <span>{label}</span>
                <Icon name={open ? "expand_more" : "chevron_right"} aria-hidden />
              </button>
            </div>
            {open && (
              <div className="class-layout-relation-kind-content">
                {!allowed && <p className="hint">{t("schema.kind_not_allowed_kept")}</p>}
                {kind === "object" && (
                  <AllowedClassesSelector
                    classes={classes}
                    value={field.allowed_classes}
                    onChange={(allowed_classes) => onPatch({ allowed_classes })}
                  />
                )}
                {kind === "asset" && (
                  <RestrictionSelector
                    title={t("schema.allowed_asset_types")}
                    options={[["image", t("assets.type_images")], ["document", t("schema.subtype_documents")], ["video", t("assets.type_videos")], ["audio", t("assets.type_audio")], ["other", t("schema.subtype_other_files")]]}
                    value={field.allowed_asset_types}
                    onChange={(allowed_asset_types) => onPatch({ allowed_asset_types })}
                  />
                )}
                {kind === "document" && (
                  <RestrictionSelector
                    title={t("schema.allowed_page_types")}
                    options={[["document", t("schema.subtype_pages")], ["snippet", t("selector.type_snippet")], ["link", t("selector.type_link")], ["email", t("schema.subtype_emails")]]}
                    value={field.allowed_document_types}
                    onChange={(allowed_document_types) => onPatch({ allowed_document_types })}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

function RestrictionSelector({ title, options, value, onChange }: {
  title: string;
  options: [string, string][];
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>{title}</legend>
      <p className="hint">{t("schema.no_restriction_hint")}</p>
      {options.map(([key, label]) => (
        <label key={key} className="class-layout-check">
          <StudioCheckbox checked={selected.includes(key)} onChange={(event) => {
            onChange(updateAllowedClasses(value, [key], event.target.checked, key));
          }} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

export function AllowedClassesSelector({
  classes,
  value,
  onChange,
}: {
  classes: Class[] | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  const matches = (entry: Class, candidate: string) => candidate === entry.key || candidate === entry.name;
  const unknown = selected.filter((candidate) => !classes?.some((entry) => matches(entry, candidate)));

  const toggle = (values: string[], checked: boolean, replacement: string) => {
    onChange(updateAllowedClasses(value, values, checked, replacement));
  };

  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>{t("schema.allowed_classes")}</legend>
      <p className="hint">{t("schema.classes_no_restriction_hint")}</p>
      <p className="hint">{t("schema.existing_values_hint")}</p>
      {classes === null ? (
        <p className="hint">{t("schema.classes_loading")}</p>
      ) : (
        <>
          {classes.map((entry) => {
            const key = entry.key || entry.name;
            const aliases = [entry.name, key];
            return (
              <label className="class-layout-check" key={entry.id}>
                <StudioCheckbox
                  checked={selected.some((candidate) => matches(entry, candidate))}
                  onChange={(event) => toggle(aliases, event.target.checked, key)}
                />
                {entry.name}
              </label>
            );
          })}
          {unknown.map((candidate) => (
            <label className="class-layout-check" key={candidate}>
              <StudioCheckbox
                checked
                onChange={(event) => toggle([candidate], event.target.checked, candidate)}
              />
              {candidate} {t("schema.class_not_found")}
            </label>
          ))}
          {classes.length === 0 && <p className="hint">{t("schema.no_classes")}</p>}
        </>
      )}
    </fieldset>
  );
}

export function updateAllowedClasses(value: string, aliases: string[], checked: boolean, key: string): string {
  const remaining = value.split(",").map((part) => part.trim()).filter((candidate) => candidate && !aliases.includes(candidate));
  return (checked ? [...remaining, key] : remaining).join(", ");
}

export function groupFieldTypes(fieldTypes: FieldType[]): { label: string; types: FieldType[] }[] {
 // editor-style grouping of the field type palette: text,
  // numbers, dates & times, selection, relations, media,
  // structured data, geo, languages, CRM — every built-in type
  // lands in exactly one curated group; bundles' custom types
  // fall through to the descriptor groups / "Other" below.
  const definitions: { label: string; names: string[] }[] = [
    { label: t("fields.group_text"), names: ["input", "textarea", "wysiwyg", "password", "urlslug"] },
    { label: t("fields.group_numbers"), names: ["number", "slider", "quantityvalue"] },
    { label: t("fields.group_dates_times"), names: ["date", "datetime", "time", "daterange"] },
    { label: t("fields.group_select"), names: ["checkbox", "select", "multiselect"] },
    { label: t("fields.group_relations"), names: ["relation", "relations", "link"] },
    { label: t("fields.group_media"), names: ["asset", "assets"] },
    { label: t("fields.group_structured"), names: ["fieldcollection"] },
    { label: t("fields.group_geo"), names: ["country", "countries"] },
    { label: t("fields.group_languages"), names: ["language", "languages"] },
    { label: "CRM", names: ["firstname", "lastname", "email", "gender", "newsletteractive", "newsletterconfirmed"] },
  ];
  const remaining = new Set(fieldTypes);
  const groups = definitions.flatMap(({ label, names }) => {
    const types = names.flatMap((name) => {
      const match = fieldTypes.find((fieldType) => fieldType.name === name);
      if (!match) {
        return [];
      }
      remaining.delete(match);
      return [match];
    });
    return types.length > 0 ? [{ label, types }] : [];
  });
  if (remaining.size > 0) {
    groups.push({ label: t("fields.group_other"), types: [...remaining].sort((left, right) => left.name.localeCompare(right.name)) });
  }
  return groups;
}

export function fieldTypeLabel(name: string): string {
  // Every built-in type has a catalog label (fields.type_<name> in
  // all five UI languages); custom bundle types keep their
  // descriptor label from the registry when present.
  const key = `fields.type_${name}`;
  const translated = t(key);
  if (translated !== key) {
    return translated;
  }
  const legacy: Record<string, string> = {
    firstname: t("fields.preset_firstname"),
    lastname: t("fields.preset_lastname"),
    email: t("fields.preset_email"),
    gender: t("fields.preset_gender"),
    newsletteractive: t("fields.preset_newsletter_active"),
    newsletterconfirmed: t("fields.preset_newsletter_confirmed"),
  };
  return legacy[name] ?? name;
}
