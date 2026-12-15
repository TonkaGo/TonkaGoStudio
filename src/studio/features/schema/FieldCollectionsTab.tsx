// Field collection tab: same tree/inspector experience as classes
// (layout, per-field settings, right-click type conversion).
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import {
  createFieldCollection,
  deleteFieldCollection,
  listFieldCollections,
  updateFieldCollection,
} from "../../../api/fieldcollections";
import { listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import { listClasses, listFieldTypes, type FieldType } from "../../../api/endpoints";
import type { Class, ClassField, ClassLayoutNode } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { uiConfirm } from "../../ui/dialogs";
import { ActionFooter } from "../../ui/ActionFooter";
import { ClassLayoutEditor, type EditableField } from "./ClassLayoutEditor";
import { nextFieldName, removeLayoutField, renameLayoutField, splitList, toEditable } from "./ClassTab";

interface Props {
  collectionKey: string;
}

export function FieldCollectionsTab({ collectionKey }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === state.activeKey && tab.dirty));
  const forceClose = useTabsStore((state) => state.forceClose);
  const setDirty = useTabsStore((state) => state.setDirty);
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [fields, setFields] = useState<EditableField[]>([]);
  const [layout, setLayout] = useState<ClassLayoutNode[]>([]);
  const [fieldTypes, setFieldTypes] = useState<FieldType[]>([]);
  const [classes, setClasses] = useState<Class[] | null>(null);
  const [optionLists, setOptionLists] = useState<SelectOptionList[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isNew = collectionKey === "new";

  useEffect(() => {
    void listFieldTypes()
      .then(setFieldTypes)
      .catch((err) => setError(messageOf(err)));
    void listClasses()
      .then(setClasses)
      .catch((err) => setError(messageOf(err)));
    void listSelectOptions()
      .then(setOptionLists)
      .catch(() => setOptionLists([]));
  }, []);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setKey("");
    setTitle("");
    if (isNew) {
      setFields([toEditable({ name: "feld_1", type: "input" })]);
      setLayout([{ type: "field", field: "feld_1" }]);
      return;
    }
    setFields([]);
    setLayout([]);
    if (!collectionKey) {
      return;
    }
    void listFieldCollections()
      .then((collections) => {
        const collection = collections.find((item) => item.key === collectionKey);
        if (!collection) {
          setError(t("collections.not_found", { collectionKey: collectionKey }));
          return;
        }
        setKey(collection.key);
        setTitle(collection.title);
        setFields(collection.fields.fields.map(toEditable));
        setLayout(
          collection.fields.layout ??
            collection.fields.fields.map((field) => ({ type: "field" as const, field: field.name })),
        );
      })
      .catch((err) => setError(messageOf(err)));
  }, [collectionKey, isNew]);

  const touch = () => setDirty(activeKey, true);

  const patchField = (index: number, patch: Partial<EditableField>) => {
    const oldName = fields[index]?.name;
    if (patch.name !== undefined && oldName && patch.name !== oldName) {
      setLayout((current) => renameLayoutField(current, oldName, patch.name ?? oldName));
    }
    setFields((current) => current.map((field, position) => (position === index ? { ...field, ...patch } : field)));
    touch();
  };

  const removeField = (name: string) => {
    setFields((current) => current.filter((field) => field.name !== name));
    setLayout((current) => removeLayoutField(current, name));
    touch();
  };

  const addField = (type: string) => {
    const name = nextFieldName(fields);
    setFields((current) => [...current, { ...toEditable({ name, type }) }]);
    touch();
    return name;
  };

  const buildDefinition = () => ({
    fields: fields.map((field) => {
      const definition: ClassField = { name: field.name.trim(), type: field.type };
      if (field.required) definition.required = true;
      const options = splitList(field.options);
      if (field.options_provider?.trim()) definition.options_provider = field.options_provider.trim();
      if (field.max_items && field.max_items > 0) definition.max_items = field.max_items;
      if (options.length > 0) definition.options = options;
      const allowedClasses = splitList(field.allowed_classes);
      if (allowedClasses.length > 0) definition.allowed_classes = allowedClasses;
      const allowed = splitList(field.allowed);
      if (allowed.length > 0) definition.allowed = allowed;
      const allowedAssetTypes = splitList(field.allowed_asset_types);
      if (allowedAssetTypes.length > 0) definition.allowed_asset_types = allowedAssetTypes;
      const allowedDocumentTypes = splitList(field.allowed_document_types);
      if (allowedDocumentTypes.length > 0) definition.allowed_document_types = allowedDocumentTypes;
      if (field.title.trim() !== "") definition.title = field.title.trim();
      if (field.title_key.trim() !== "") definition.title_key = field.title_key.trim();
      if (field.tooltip.trim() !== "") definition.tooltip = field.tooltip.trim();
      if (field.tooltip_key.trim() !== "") definition.tooltip_key = field.tooltip_key.trim();
      if (field.width !== "") definition.width = field.width;
      return definition;
    }),
    layout,
  });

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const definition = buildDefinition();
      if (isNew) {
        const created = await createFieldCollection(csrfToken ?? "", { key, title, fields: definition });
        setDirty(activeKey, false);
        notifyTreeChanged();
        openTab({ kind: "fieldcollections", title: created.title || created.key, ref: created.key });
        forceClose(activeKey);
      } else {
        const updated = await updateFieldCollection(csrfToken ?? "", collectionKey, { title, fields: definition });
        setDirty(activeKey, false);
        notifyTreeChanged();
        openTab({ kind: "fieldcollections", title: updated.title || updated.key, ref: updated.key });
        setNotice(t("collections.saved"));
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    const tab = useTabsStore.getState().tabs.find((candidate) => candidate.key === activeKey);
    if (tab?.dirty) {
      const confirmed = await uiConfirm(t("schema.discard_confirm", { title: tab.title }), {
        title: t("common.discard_title"),
        confirmLabel: t("common.discard"),
        danger: true,
      });
      if (!confirmed) {
        return;
      }
    }
    forceClose(activeKey);
  };

  const remove = async () => {
    const confirmed = await uiConfirm(
      t("collections.delete_confirm", { collectionKey: collectionKey }),
      { title: t("collections.delete_title"), confirmLabel: t("common.delete"), danger: true },
    );
    if (!confirmed) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteFieldCollection(csrfToken ?? "", collectionKey);
      notifyTreeChanged();
      openTab({ kind: "fieldcollections", title: t("collections.title"), ref: "" });
      forceClose(activeKey);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  if (!collectionKey) {
    return (
      <div className="fieldcollections-tab">
        <h2>{t("collections.title")}</h2>
        <p>{t("collections.select_hint")}</p>
      </div>
    );
  }

  return (
    <div className="class-tab">
      <div className="class-panel-content">
        {error && <p role="alert">{error}</p>}
        {notice && <p className="ok">{notice}</p>}
        <ClassLayoutEditor
          className={title}
          classKey={key}
          groupName=""
          kindLabel="Feldsammlung"
          keyEditable={isNew}
          hideGroup
          allowLocalized={false}
          fields={fields}
          fieldTypes={fieldTypes.filter((type) => type.name !== "fieldcollection")}
          classes={classes}
          collectionKeys={[]}
        optionLists={optionLists}
          layout={layout}
          onClassChange={(patch) => {
            if (patch.name !== undefined) setTitle(patch.name);
            if (patch.key !== undefined) setKey(patch.key);
            touch();
          }}
          onChange={(next) => {
            setLayout(next);
            touch();
          }}
          onAddField={addField}
          onPatchField={patchField}
          onRemoveField={removeField}
        />
      </div>
      <ActionFooter label={t("collections.actions")} info={<>
          <strong>{title || key || t("collections.new")}</strong>
          {isDirty && <span>{t("common.unsaved")}</span>}
        </>}>
          <button type="button" disabled={busy} onClick={() => void save()}>
            {t("common.save")}
          </button>
          {!isNew && (
            <button type="button" className="context-danger" disabled={busy} onClick={() => void remove()}>
              {t("common.delete")}
            </button>
          )}
          <button type="button" className="context-danger" disabled={busy} onClick={() => void discard()}>
            {t("common.discard")}
          </button>
      </ActionFooter>
    </div>
  );
}
