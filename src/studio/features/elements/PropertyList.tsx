// Own and inherited properties of an element.
import { useEffect, useRef, useState } from "react";

import {
  listPredefinedForElement,
  type ElementKind,
  type ElementProperty,
  type PredefinedProperty,
} from "../../../api/elements";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { PROPERTY_TYPES, PropertiesTable } from "./PropertiesTable";
import { propertyTypeLabelKey } from "./PropertyValueEditor";

/*__DEP_IMPORTS__*/

// PropertyList shows the resolved properties in the shared
// PropertiesTable (same grid as the predefined definitions):
// inherited ones are read-only (they carry the source path), own ones
// carry a type-correct editor and an inheritable toggle. Defined
// properties offered for this element kind can be pulled onto the
// element; a free-form custom row stays in the table footer.
export function PropertyList({
  kind,
  id,
  properties,
  busy,
  onSave,
  onRemove,
  onDirtyChange,
  saveRef,
}: {
  kind: ElementKind;
  id: number;
  properties: ElementProperty[];
  busy: boolean;
  /** Persist the full staged draft (adds, edits, removes) in one go. */
  onSave: (property: ElementProperty) => Promise<void>;
  onRemove: (key: string) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const t = useT();
  const pushToast = useToastStore((state) => state.push);
  const [draftKey, setDraftKey] = useState("");
  const [draftType, setDraftType] = useState("text");
  const [definitions, setDefinitions] = useState<PredefinedProperty[]>([]);
  const [selectedDefinition, setSelectedDefinition] = useState("");
  const [viewMode, setViewMode] = useState<"editable" | "all">("all");
  const [customOpen, setCustomOpen] = useState(false);
 // Staged draft (editor-style): adds/edits/removes apply locally
  // first and only persist on Save, so an accidental delete can be
  // discarded by reloading the tab.
  const [draft, setDraft] = useState<ElementProperty[] | null>(null);
  const [removedKeys, setRemovedKeys] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const staged = draft ?? properties;
  const dirtyKeys = new Set<string>();
  for (const entry of staged) {
    const original = properties.find((candidate) => candidate.key === entry.key && !candidate.inherited);
    if (!original || original.data !== entry.data || original.inheritable !== entry.inheritable || original.type !== entry.type) {
      dirtyKeys.add(entry.key);
    }
  }
  const isDirty = dirtyKeys.size > 0 || removedKeys.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // The owning tab's Save flushes this draft (same save action,
  // same versioning as editables).
  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = async () => {
      await saveDraftRef.current();
    };
    return () => {
      saveRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveRef]);

  const stageProperty = (next: ElementProperty) => {
    setDraft((current) => {
      const base = current ?? properties;
      const exists = base.some((entry) => entry.key === next.key);
      return exists
        ? base.map((entry) => (entry.key === next.key ? { ...entry, ...next } : entry))
        : [...base, next];
    });
    setRemovedKeys((current) => current.filter((key) => key !== next.key));
  };

  const stageRemove = (key: string) => {
    setDraft((current) => (current ?? properties).filter((entry) => entry.key !== key));
    setRemovedKeys((current) => {
      const wasOwn = properties.some((entry) => entry.key === key && !entry.inherited);
      return wasOwn && !current.includes(key) ? [...current, key] : current;
    });
  };

  const saveDraftRef = useRef<() => Promise<void>>(async () => undefined);
  const saveDraft = async () => {
    setSaving(true);
    try {
      for (const key of removedKeys) {
        await onRemove(key);
      }
      for (const entry of staged) {
        if (entry.inherited) continue;
        if (dirtyKeys.has(entry.key)) {
          await onSave({ ...entry, inherited: false });
        }
      }
      setDraft(null);
      setRemovedKeys([]);
      pushToast(t("extras.properties_saved"), "success");
      onDirtyChange?.(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  saveDraftRef.current = saveDraft;

  useEffect(() => {
    let active = true;
    listPredefinedForElement(kind, id)
      .then((rows) => {
        if (active) setDefinitions(rows);
      })
      .catch(() => {
        if (active) setDefinitions([]);
      });
    return () => {
      active = false;
    };
  }, [kind, id]);

  const ownKeys = new Set(staged.filter((property) => !property.inherited).map((property) => property.key));
  const availableDefinitions = definitions.filter((definition) => !ownKeys.has(definition.key));

  const submitDraft = () => {
    if (!draftKey.trim()) {
      return;
    }
    stageProperty({ key: draftKey.trim(), type: draftType, data: "", inheritable: false, inherited: false });
    setDraftKey("");
    setDraftType("text");
    pushToast(t("extras.property_added", { key: draftKey.trim() }), "success");
  };

  const visibleProperties = viewMode === "all" ? staged : staged.filter((property) => !property.inherited);

  return (
    <div className="extras-properties">
      <div className="extras-properties-toolbar" role="group" aria-label={t("extras.properties")}>
        <div className="extras-properties-segment" role="tablist" aria-label={t("extras.properties_view")}>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "editable"}
            className={viewMode === "editable" ? "is-active" : ""}
            onClick={() => setViewMode("editable")}
          >
            {t("extras.properties_editable")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "all"}
            className={viewMode === "all" ? "is-active" : ""}
            onClick={() => setViewMode("all")}
          >
            {t("extras.properties_all")}
          </button>
        </div>
        {availableDefinitions.length > 0 && (
          <select
            className="extras-properties-defined"
            value={selectedDefinition}
            disabled={busy}
            aria-label={t("extras.property_add_defined")}
            onChange={(event) => {
              const key = event.target.value;
              setSelectedDefinition(key);
              if (key) {
                const definition = definitions.find((candidate) => candidate.key === key);
                if (definition) {
                  stageProperty({
                    key: definition.key,
                    type: definition.type,
                    data: definition.data,
                    inheritable: definition.inheritable,
                    inherited: false,
                  });
                  setSelectedDefinition("");
                  pushToast(t("extras.property_added", { key: definition.key }), "success");
                }
              }
            }}
          >
            <option value="">{t("extras.predefined_properties")}</option>
            {availableDefinitions.map((definition) => (
              <option key={definition.key} value={definition.key}>
                {definition.name} ({definition.key})
              </option>
            ))}
          </select>
        )}
        {!customOpen ? (
          <button
            type="button"
            className="extras-properties-new"
            disabled={busy}
            onClick={() => setCustomOpen(true)}
          >
            <Icon name="add_box" aria-hidden /> {t("extras.new_custom_property")}
          </button>
        ) : (
          <form
            className="extras-properties-custom-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draftKey.trim()) return;
              void submitDraft();
              setCustomOpen(false);
            }}
          >
            <input
              autoFocus
              placeholder={t("extras.property_key")}
              value={draftKey}
              onChange={(event) => setDraftKey(event.target.value)}
              disabled={busy}
              aria-label={t("extras.property_key")}
            />
            <select value={draftType} onChange={(event) => setDraftType(event.target.value)} disabled={busy} aria-label={t("common.type")}>
              {PROPERTY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(propertyTypeLabelKey(type))}
                </option>
              ))}
            </select>
            <button type="submit" className="extras-add" disabled={busy || !draftKey.trim()} aria-label={t("extras.property_add")}>
              <Icon name="check" aria-hidden />
            </button>
            <button
              type="button"
              className="extras-remove"
              disabled={busy}
              aria-label={t("common.cancel")}
              onClick={() => setCustomOpen(false)}
            >
              <Icon name="close" aria-hidden />
            </button>
          </form>
        )}
      </div>
      <PropertiesTable
        mode="element"
        properties={visibleProperties}
        definitions={definitions}
        busy={busy || saving}
        onSaveProperty={async (property) => { stageProperty(property); }}
        onRemoveProperty={async (key) => { stageRemove(key); }}
        emptyLabel={t("extras.no_properties")}
      />
    </div>
  );
}
