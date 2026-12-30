// Input of one object field, chosen by its type.
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { FieldCollection } from "../../../api/fieldcollections";
import { resolvedSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import type { ClassField } from "../../../api/types";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { CountryPicker } from "../../ui/CountryPicker";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { Icon } from "../../ui/Icon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { ReferenceInput } from "../../ui/ReferenceInput";
import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { buildWysiwygEditor } from "../../wysiwyg";
import { resolveDroppedLink } from "../documents/linkDrop";
import { builtinKindOf, editorKindOf } from "./fieldTypes";
import { parseCollectionEntries, parseMultiselectValue } from "./objectData";
import {
  collectionEntryString,
  parseCollectionEntryValue,
  parseDateRangeValue,
  parseQuantityValue,
  sliderBoundsOf,
} from "./objectFieldValues";

// useEditorKind resolves the widget kind of a field type: the builtin
// fallback renders immediately, the descriptor (bundles, custom types)
// refines it as soon as the registry index is loaded. Special widget
// shapes that the generic kinds cannot express keep dedicated kinds.
function useEditorKind(fieldType: string): string {
  const special = fieldType === "gender" || fieldType === "multiselect" || fieldType === "email" || fieldType === "datetime" || fieldType === "time";
  const [kind, setKind] = useState(() => (special ? fieldType : builtinKindOf(fieldType)));
  useEffect(() => {
    if (special) {
      setKind(fieldType);
      return;
    }
    let active = true;
    void editorKindOf(fieldType).then((resolved) => {
      if (active) {
        setKind(resolved);
      }
    });
    return () => {
      active = false;
    };
  }, [fieldType]);
  return kind;
}

// FieldInput renders the editor for one field of the class definition.
// The widget kind comes from the field type descriptor (editor_kind);
// special widget shapes (email, gender, multiselect) keep their own
// cases, custom types render with the declared generic widget.
export function FieldInput({
  field,
  labelText,
  tooltipText,
  language,
  value,
  collections,
  optionLists = [],
  inherited = false,
  onRestoreInheritance,
  onChange,
}: {
  field: ClassField;
  labelText: string;
  tooltipText: string;
  language: string;
  value: string;
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  inherited?: boolean;
  onRestoreInheritance?: () => void;
  onChange: (field: ClassField, value: string) => void;
}) {
  const t = useT();
  const id = `field-${field.name}`;
  // Provider-backed selects show the list labels; the value stays
  // the stored key. A missing list renders the hint instead of an
  // empty select (the server rejects every value fail-closed).
  const providerList = field.options_provider
    ? optionLists.find((candidate) => candidate.key === field.options_provider)
    : undefined;
  const providerMissing = !!field.options_provider && !optionLists.some((candidate) => candidate.key === field.options_provider);
  const [resolvedOptions, setResolvedOptions] = useState<Array<{ value: string; label: string }> | null>(null);
  useEffect(() => {
    if (!providerList?.source_class_key) {
      setResolvedOptions(null);
      return;
    }
    let active = true;
    void resolvedSelectOptions(providerList.key)
      .then((rows) => { if (active) setResolvedOptions(rows); })
      .catch(() => { if (active) setResolvedOptions([]); });
    return () => { active = false; };
  }, [providerList?.key, providerList?.source_class_key]);
  const effectiveOptions = resolvedOptions ?? providerList?.options ?? [];
  const kind = useEditorKind(field.type);
  // Native studio module widgets (bundle registrations via the SDK)
  // win over the generic kind widgets.
  const moduleWidget = useSdkStore((state) => state.widgets[field.type]);
  const restore = onRestoreInheritance && (
    <button
      type="button"
      className="inheritance-restore"
      title={t("objects.reset_inheritance")}
      aria-label={t("objects.reset_inheritance")}
      onClick={onRestoreInheritance}
    >
      <Icon name="close" aria-hidden />
    </button>
  );
  const label = (
    <>
      {labelText}
      {field.required && <span className="required">*</span>}
      {field.localized && <span className="hint"> ({language.toUpperCase()})</span>}
      {restore}
    </>
  );

  let input;
  if (moduleWidget) {
    input = moduleWidget(field, value, (next) => onChange(field, next)) as ReactNode;
  } else if (field.type === "wysiwyg") {
    input = <WysiwygField value={value} onChange={(html) => onChange(field, html)} />;
  } else switch (kind) {
    case "reference":
      input = <ReferenceInput field={field} value={value} onChange={(next) => onChange(field, next)} />;
      break;
    case "textarea":
      input = (
        <StudioTextarea rows={4} id={id} aria-required={field.required || undefined} value={value} onChange={(event) => onChange(field, event.target.value)} />
      );
      break;
    case "email":
      input = <StudioInput type="email" id={id} aria-required={field.required || undefined} value={value} onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "checkbox":
      input = (
        <StudioCheckbox
          id={id}
          checked={value === "true" || value === "1"}
          onChange={(event) => onChange(field, event.target.checked ? "true" : "false")}
        />
      );
      break;
    case "select":
      input = providerMissing ? (
        <p role="alert">{t("objects.provider_missing", { key: field.options_provider ?? "" })}</p>
      ) : (
        <StudioSelect id={id} required={field.required} value={value} onChange={(selectedValue) => onChange(field, selectedValue)}
          options={[
            { value: "", label: "–" },
            ...(providerList ? effectiveOptions : (field.options ?? []).map(item => ({ value: item, label: item }))),
          ]}
        />
      );
      break;
    case "gender":
      input = (
        <StudioSelect id={id} required={field.required} value={value} onChange={(selectedValue) => onChange(field, selectedValue)}
          options={[
            { value: "", label: "–" },
            { value: "male", label: t("objects.gender_male") },
            { value: "female", label: t("objects.gender_female") },
            { value: "other", label: t("objects.gender_other") },
            { value: "unknown", label: t("objects.gender_unknown") },
          ]}
        />
      );
      break;
    case "country":
      input = <CountryPicker id={id} value={value} onChange={(next) => onChange(field, next)} />;
      break;
    case "countries":
      input = <CountryPicker id={id} value={value} onChange={(next) => onChange(field, next)} multiple />;
      break;
    case "multiselect": {
      let selected: Set<string>;
      try {
        selected = new Set(parseMultiselectValue(value));
      } catch (err) {
        input = <p role="alert">{messageOf(err)}</p>;
        break;
      }
      const msOptions = providerMissing
        ? []
        : providerList
          ? effectiveOptions.map((option) => ({ value: option.value, label: option.label }))
          : (field.options ?? []).map((option) => ({ value: option, label: option }));
      input = providerMissing ? (
        <p role="alert">{t("objects.provider_missing", { key: field.options_provider ?? "" })}</p>
      ) : (
        <div className="multiselect">
          {msOptions.map((option) => (
            <label key={option.value} className="multiselect-option">
              <StudioCheckbox
                checked={selected.has(option.value)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) {
                    next.add(option.value);
                  } else {
                    next.delete(option.value);
                  }
                  onChange(field, JSON.stringify(Array.from(next)));
                }}
              />
              {option.label}
            </label>
          ))}
        </div>
      );
      break;
    }
    case "date":
      input = <DateTimePicker mode="date" id={id} value={value} ariaLabel={field.name} onChange={(next) => onChange(field, next)} />;
      break;
    case "datetime":
      input = <DateTimePicker mode="datetime" id={id} value={value} ariaLabel={field.name} onChange={(next) => onChange(field, next)} />;
      break;
    case "time":
      input = <StudioInput type="time" id={id} aria-required={field.required || undefined} value={value} onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "number":
      input = <StudioInput type="number" id={id} aria-required={field.required || undefined} value={value} onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "password":
      input = <StudioInput type="password" id={id} aria-required={field.required || undefined} value={value} autoComplete="new-password" onChange={(event) => onChange(field, event.target.value)} />;
      break;
    case "slider": {
      const [sMin, sMax, sStep] = sliderBoundsOf(field);
      const num = Number(value);
      input = (
        <span className="slider-field">
          <input
            type="range"
            id={id}
            min={sMin}
            max={sMax}
            step={sStep}
            value={Number.isFinite(num) ? num : sMin}
            onChange={(event) => onChange(field, event.target.value)}
          />
          <StudioInput
            type="number"
            aria-label={t("objects.slider_value")}
            min={sMin}
            max={sMax}
            step={sStep}
            value={value}
            onChange={(event) => onChange(field, event.target.value)}
          />
        </span>
      );
      break;
    }
    case "color":
      input = <ColorField id={id} value={value} onChange={(next) => onChange(field, next)} />;
      break;
    case "link":
      input = <LinkField id={id} value={value} onChange={(next) => onChange(field, next)} />;
      break;
    case "language":
      input = <LanguagePicker id={id} value={value} onChange={(next) => onChange(field, next)} />;
      break;
    case "languages":
      input = <LanguagePicker id={id} value={value} multiple onChange={(next) => onChange(field, next)} />;
      break;
    case "daterange": {
      const range = parseDateRangeValue(value);
      input = (
        <span className="daterange-field">
          <DateTimePicker
            mode="date"
            id={id}
            ariaLabel={t("objects.daterange_from")}
            value={range.from}
            onChange={(next) => onChange(field, JSON.stringify({ from: next, to: range.to }))}
          />
          <DateTimePicker
            mode="date"
            ariaLabel={t("objects.daterange_to")}
            value={range.to}
            onChange={(next) => onChange(field, JSON.stringify({ from: range.from, to: next }))}
          />
        </span>
      );
      break;
    }
    case "quantityvalue": {
      const qv = parseQuantityValue(value);
      input = (
        <span className="quantityvalue-field">
          <StudioInput
            type="number"
            id={id}
            aria-label={t("objects.quantity_value")}
            value={qv.value}
            onChange={(event) => onChange(field, JSON.stringify({ value: event.target.value === "" ? null : Number(event.target.value), unit: qv.unit }))}
          />
          <StudioInput
            aria-label={t("objects.quantity_unit")}
            value={qv.unit}
            onChange={(event) => onChange(field, JSON.stringify({ value: qv.value === "" ? null : Number(qv.value), unit: event.target.value }))}
          />
        </span>
      );
      break;
    }
    case "collection": {
      let entries: { type: string; data: Record<string, unknown> }[];
      try {
        entries = parseCollectionEntries(value);
      } catch (err) {
        input = <p role="alert">{messageOf(err)}</p>;
        break;
      }
      input = (
        <CollectionEditor
          entries={entries}
          allowedKeys={field.options ?? []}
          collections={collections}
          optionLists={optionLists}
                    language={language}
          onChange={(next) => onChange(field, JSON.stringify(next))}
        />
      );
      break;
    }
    default:
      input = <StudioInput id={id} aria-required={field.required || undefined} value={value} onChange={(event) => onChange(field, event.target.value)} />;
  }

  if (["relation", "relations", "asset", "assets"].includes(field.type)) {
    return (
      <div className={`field ${field.width === "half" ? "field-half" : ""} ${field.width === "third" ? "field-third" : ""} ${inherited ? "field-inherited" : ""}`}>
        <span>{label}</span>
        {tooltipText.trim() && <small className="field-tooltip">{tooltipText.trim()}</small>}
        {input}
      </div>
    );
  }
  return (
    <label
      htmlFor={id}
      className={`field ${field.width === "half" ? "field-half" : ""} ${field.width === "third" ? "field-third" : ""} ${inherited ? "field-inherited" : ""}`}
      title={tooltipText.trim() || undefined}
    >
      {label}
      {tooltipText.trim() && <small className="field-tooltip">{tooltipText.trim()}</small>}
      {input}
    </label>
  );
}

// WysiwygField renders the shared rich-text editor for object wysiwyg
// fields; external value changes (restore, reload) replace the content
// while the field is not being edited.
function WysiwygField({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const setHTMLRef = useRef<((html: string) => void) | null>(null);
  const emittedRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const { setHTML, destroy } = buildWysiwygEditor(document, container, value, (html) => {
      emittedRef.current = html;
      onChangeRef.current(html);
    }, "", "120px", [], undefined, undefined, resolveDroppedLink);
    setHTMLRef.current = setHTML;
    return destroy;
    // The editor builds once per field instance; value flows through
    // the sync effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (value === emittedRef.current) {
      return;
    }
    const container = containerRef.current;
    if (container && container.contains(document.activeElement)) {
      return;
    }
    emittedRef.current = value;
    setHTMLRef.current?.(value);
  }, [value]);

  return <div ref={containerRef} className="object-wysiwyg" />;
}

// CollectionEditor edits the entries of a fieldcollection field as
// blocks whose values follow the referenced collection definition.
export function CollectionEditor({
  entries,
  allowedKeys,
  collections,
  optionLists = [],
  language,
  onChange,
}: {
  entries: { type: string; data: Record<string, unknown> }[];
  allowedKeys: string[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  language: string;
  onChange: (next: { type: string; data: Record<string, unknown> }[]) => void;
}) {
  const t = useT();
  const [newKey, setNewKey] = useState(allowedKeys[0] ?? "");

  const patchEntry = (index: number, data: Record<string, unknown>) => {
    onChange(entries.map((entry, i) => (i === index ? { ...entry, data } : entry)));
  };

  const removeEntry = (index: number) => {
    onChange(entries.filter((_, i) => i !== index));
  };

  const addEntry = () => {
    if (!newKey) {
      return;
    }
    onChange([...entries, { type: newKey, data: {} }]);
  };

  const collectionOf = (key: string) => collections.find((candidate) => candidate.key === key);

  return (
    <div className="collection-editor">
      {entries.map((entry, index) => {
        const collection = collectionOf(entry.type);
        const entryFields = collection?.fields?.fields ?? [];
        return (
          <div key={index} className="collection-entry">
            <div className="collection-entry-head">
              <strong>{entry.type}</strong>
              {collection?.title && <span className="tree-hint"> {collection.title}</span>}
              <button type="button" className="tree-row-action" aria-label={t("collections.entry_remove")} onClick={() => removeEntry(index)}>
                <Icon name="close" aria-hidden />
              </button>
            </div>
            {entryFields.map((entryField) => {
              const entryValue = entry.data[entryField.name];
              if (["relation", "relations", "asset", "assets"].includes(entryField.type)) {
                if (entryField.localized && entryValue != null &&
                    (typeof entryValue !== "object" || Array.isArray(entryValue))) {
                  return <p key={entryField.name} role="alert">{t("objects.invalid_localized_relation")} {entryField.name}</p>;
                }
                const localized = entryField.localized ? (entryValue as Record<string, unknown> | null | undefined) ?? {} : null;
                const currentValue = localized ? localized[language] : entryValue;
                return (
                  <div key={entryField.name} className="field">
                    <span>{entryField.title || entryField.name}{localized && ` (${language.toUpperCase()})`}</span>
                    <ReferenceInput
                      field={entryField}
                      value={currentValue == null ? "" : JSON.stringify(currentValue)}
                      onChange={(next) => {
                        const parsed = next === "" ? undefined : JSON.parse(next);
                        const updated = localized ? { ...localized, [language]: parsed } : parsed;
                        patchEntry(index, { ...entry.data, [entryField.name]: updated });
                      }}
                    />
                  </div>
                );
              }
              // All other types go through the same FieldInput as
              // object fields (password, slider, color, link,
              // languages, daterange, quantityvalue included); the
              // string form is the standard serialization, so
              // structured values ride as JSON and are parsed back
              // untouched by buildObjectData's collection handling.
              return (
                <FieldInput
                  key={entryField.name}
                  field={entryField}
                  labelText={entryField.title || entryField.name}
                  tooltipText=""
                  language={language}
                  value={collectionEntryString(entryValue, entryField.type)}
                  collections={collections}
          optionLists={optionLists}
                                    onChange={(_field, next) => patchEntry(index, { ...entry.data, [entryField.name]: parseCollectionEntryValue(entryField.type, next) })}
                />
              );
            })}
            {entryFields.length === 0 && (
              <p className="hint">{t("collections.undefined_type", { type: entry.type })}</p>
            )}
          </div>
        );
      })}
      {allowedKeys.length > 0 && (
        <div className="collection-add">
          <StudioSelect value={newKey} onChange={setNewKey}
            options={allowedKeys.map(key => ({ value: key, label: key }))}
          />
          <StudioButton icon="add" onClick={addEntry}>
            {t("collections.entry_add")}
          </StudioButton>
        </div>
      )}
      {entries.length === 0 && allowedKeys.length === 0 && (
        <p className="hint">{t("collections.none_for_field")}</p>
      )}
    </div>
  );
}

// --- editor-style field helpers (slider, daterange, quantityvalue,
// color, link): parse helpers are defensive (empty/invalid stored
// values render as empty inputs instead of throwing).

function rgbaToHex(rgba: string): string {
  const match = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0\.\d+)\s*\)$/.exec(rgba.trim());
  if (!match) return "#000000";
  const hex = (part: string) => Number(part).toString(16).padStart(2, "0");
  return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
}

function ColorField({ id, value, onChange }: { id: string; value: string; onChange: (next: string) => void }) {
  const rgba = value && /^rgba\(/.test(value) ? value : "rgba(0, 0, 0, 1)";
  const alphaMatch = /,\s*(0|1|0\.\d+)\s*\)$/.exec(rgba);
  const alpha = alphaMatch ? Number(alphaMatch[1]) : 1;
  return (
    <span className="color-field">
      <input
        type="color"
        id={id}
        value={rgbaToHex(rgba)}
        onChange={(event) => {
          const hex = event.target.value;
          const r = parseInt(hex.slice(1, 3), 16);
          const g = parseInt(hex.slice(3, 5), 16);
          const b = parseInt(hex.slice(5, 7), 16);
          onChange(`rgba(${r}, ${g}, ${b}, ${alpha})`);
        }}
      />
      <StudioInput
        aria-label="RGBA"
        value={value}
        placeholder="rgba(0, 0, 0, 1)"
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

function LinkField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const t = useT();
  return (
    <span className="link-field">
      <StudioInput
        id={id}
        type="url"
        value={value}
        placeholder={t("objects.link_placeholder")}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="hint">{t("objects.link_internal_hint")}</span>
    </span>
  );
}
