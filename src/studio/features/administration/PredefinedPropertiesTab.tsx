// Predefined properties tab of the Verwaltungsbereich (editor-style):
// global property definitions edited inline in the shared
// PropertiesTable (same grid as the element properties panel) —
// every cell saves on blur/toggle, no separate form.
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import {
  deletePredefinedProperty,
  listPredefinedProperties,
  savePredefinedProperty,
  type PredefinedProperty,
} from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { Icon } from "../../ui/Icon";
import { useToastStore } from "../../ui/toastStore";
import { PropertyValueEditor, propertyTypeLabelKey } from "../elements/PropertyValueEditor";
import { PropertiesTable, PROPERTY_TYPES } from "../elements/PropertiesTable";
import { sanitizePropertyKey } from "../elements/propertyKey";

function emptyDraftKey(): string {
  return "";
}

export function PredefinedPropertiesTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const pushToast = useToastStore((state) => state.push);
  const [definitions, setDefinitions] = useState<PredefinedProperty[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftKey, setDraftKey] = useState(emptyDraftKey());
  const [draftType, setDraftType] = useState("text");
  const [draftData, setDraftData] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftInheritable, setDraftInheritable] = useState(false);
  const [draftKinds, setDraftKinds] = useState<string[]>([]);

  const load = useCallback(() => {
    void listPredefinedProperties()
      .then(setDefinitions)
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  const saveDefinition = useCallback(
    async (definition: PredefinedProperty): Promise<void> => {
      setBusy(true);
      setError(null);
      try {
        if (definition.id > 0) {
          await savePredefinedProperty(csrfToken ?? "", { ...definition });
        } else {
          await savePredefinedProperty(csrfToken ?? "", {
            name: definition.name,
            key: definition.key,
            type: definition.type,
            data: definition.data,
            description: definition.description,
            inheritable: definition.inheritable,
            element_types: definition.element_types,
          });
        }
        load();
      } catch (err) {
        setError(messageOf(err));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [csrfToken, load],
  );

  const remove = async (definition: PredefinedProperty) => {
    if (!(await uiConfirm(t("properties.delete_confirm", { name: definition.name }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setError(null);
    try {
      await deletePredefinedProperty(csrfToken ?? "", definition.id);
      pushToast(t("properties.deleted", { name: definition.name }), "success");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const submitDraft = async () => {
    const cleanKey = sanitizePropertyKey(draftKey);
    if (!draftName.trim() || !cleanKey) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await savePredefinedProperty(csrfToken ?? "", {
        name: draftName.trim(),
        key: cleanKey,
        type: draftType,
        data: draftData,
        description: draftDescription,
        inheritable: draftInheritable,
        element_types: draftKinds,
      });
      pushToast(t("properties.created"), "success");
      setDraftName("");
      setDraftKey("");
      setDraftType("text");
      setDraftData("");
      setDraftDescription("");
      setDraftInheritable(false);
      setDraftKinds([]);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleDraftKind = (kind: string) => {
    setDraftKinds((current) =>
      current.includes(kind) ? current.filter((candidate) => candidate !== kind) : [...current, kind],
    );
  };

  return (
    <div className="predefined-properties-tab">
      <h2>{t("properties.nav")}</h2>
      <p className="hint">{t("properties.inline_hint")}</p>
      {error && <p role="alert">{error}</p>}
      <PropertiesTable
        mode="definitions"
        definitions={definitions}
        busy={busy}
        onSaveDefinition={saveDefinition}
        onRemoveDefinition={async (definition) => { await remove(definition); }}
        emptyLabel={t("properties.none_yet")}
        addRow={
          <tr className="is-add-row">
            <td>
              <input
                value={draftName}
                placeholder={t("common.name")}
                aria-label={t("common.name")}
                disabled={busy}
                onChange={(event) => setDraftName(event.target.value)}
              />
            </td>
            <td>
              <input
                value={draftKey}
                placeholder={t("properties.key_label")}
                aria-label={t("properties.key_label")}
                title={t("properties.key_hint")}
                disabled={busy}
                onChange={(event) => setDraftKey(sanitizePropertyKey(event.target.value))}
              />
            </td>
            <td>
              <select value={draftType} disabled={busy} aria-label={t("common.type")} onChange={(event) => setDraftType(event.target.value)}>
                {PROPERTY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(propertyTypeLabelKey(type))}
                  </option>
                ))}
              </select>
            </td>
            <td>
              <PropertyValueEditor
                type={draftType}
                value={draftData}
                disabled={busy}
                placeholder={t("extras.property_value_empty")}
                ariaLabel={t("properties.default_value")}
                onChange={setDraftData}
              />
            </td>
            <td>
              <label className={`extras-inherit-toggle${draftInheritable ? " is-on" : ""}`} title={t("properties.inheritable_hint")}>
                <input
                  type="checkbox"
                  checked={draftInheritable}
                  disabled={busy}
                  onChange={(event) => setDraftInheritable(event.target.checked)}
                />
                <Icon name="arrow_downward" aria-hidden />
              </label>
            </td>
            <td>
              <input
                value={draftDescription}
                placeholder={t("properties.description")}
                aria-label={t("properties.description")}
                disabled={busy}
                onChange={(event) => setDraftDescription(event.target.value)}
              />
            </td>
            <td>
              <span className="properties-kinds">
                {(["document", "asset", "object"] as const).map((kind) => {
                  const active = draftKinds.includes(kind);
                  const labelKey = kind === "document" ? "properties.for_documents" : kind === "asset" ? "properties.for_assets" : "properties.for_objects";
                  return (
                    <button
                      key={kind}
                      type="button"
                      className={`predefined-badge properties-kind-toggle${active ? " is-on" : ""}`}
                      disabled={busy}
                      aria-pressed={active}
                      title={t(labelKey)}
                      onClick={() => toggleDraftKind(kind)}
                    >
                      {t(labelKey)}
                    </button>
                  );
                })}
              </span>
            </td>
            <td>
              <button
                type="button"
                className="extras-add"
                disabled={busy || !draftName.trim() || !draftKey.trim()}
                aria-label={t("properties.new_definition")}
                onClick={() => void submitDraft()}
              >
                <Icon name="add" aria-hidden />
              </button>
            </td>
          </tr>
        }
      />
    </div>
  );
}
