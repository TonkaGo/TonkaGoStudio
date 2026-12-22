// Field collection tab: same tree/inspector experience as classes
// (layout, per-field settings, right-click type conversion).
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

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
import { uiConfirm, uiConfirmDelete } from "../../ui/dialogs";
import { ActionFooter } from "../../ui/ActionFooter";
import { ClassLayoutEditor, type EditableField } from "./ClassLayoutEditor";
import { ruleDefinition } from "./fieldRules";
import { nextFieldName, removeLayoutField, renameLayoutField, splitList, toEditable } from "./ClassTab";
import { apiFetch, apiJson } from "../../../api/client";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";

interface Props {
  collectionKey: string;
  embedded?: boolean;
  onActions?: (actions: FieldCollectionActions | null) => void;
  onCreated?: (key: string) => void;
  onDeleted?: () => void;
}

export interface FieldCollectionActions {
  save: () => void;
  discard: () => void;
  exportCollection: () => void;
  importCollection: () => void;
  reloadCollection: () => void;
  busy: boolean;
  canDelete: boolean;
  dirty: boolean;
}

export function FieldCollectionsTab({ collectionKey, embedded, onActions, onCreated, onDeleted }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === state.activeKey && tab.dirty));
  const forceClose = useTabsStore((state) => state.forceClose);
  const setDirty = useTabsStore((state) => state.setDirty);
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [group, setGroup] = useState("");
  const [icon, setIcon] = useState("");
  const [fields, setFields] = useState<EditableField[]>([]);
  const [layout, setLayout] = useState<ClassLayoutNode[]>([]);
  const [fieldTypes, setFieldTypes] = useState<FieldType[]>([]);
  const [classes, setClasses] = useState<Class[] | null>(null);
  const [optionLists, setOptionLists] = useState<SelectOptionList[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirtyLocal, setDirtyLocal] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const isNew = collectionKey === "new";

  useEffect(() => {
    void listFieldTypes()
      .then(setFieldTypes)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listClasses()
      .then(setClasses)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listSelectOptions()
      .then(setOptionLists)
      .catch(() => setOptionLists([]));
  }, []);

  useEffect(() => {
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
          pushErrorToast(t("collections.not_found", { collectionKey: collectionKey }));
          return;
        }
        setKey(collection.key);
        setTitle(collection.title);
        setGroup(collection.group_name ?? "");
        setIcon(collection.icon ?? "");
        setFields(collection.fields.fields.map(toEditable));
        setLayout(
          collection.fields.layout ??
            collection.fields.fields.map((field) => ({ type: "field" as const, field: field.name })),
        );
      })
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [collectionKey, isNew, reloadNonce]);

  const touch = () => { setDirty(activeKey, true); setDirtyLocal(true); };

  const reloadCollection = async () => {
    if (isDirty && !(await uiConfirm(t("collections.reload_confirm"), { title: t("common.reload"), confirmLabel: t("common.reload"), danger: true }))) {
      return;
    }
    setReloadNonce((current) => current + 1);
  };

  const exportCollection = async () => {
    try {
      const response = await apiFetch(`/fieldcollections/${collectionKey}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${key || collectionKey || "fieldcollection"}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importCollectionFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { kind?: string; key?: string; title?: string; fields?: unknown };
      if (!parsed.fields || typeof parsed.fields !== "object") {
        throw new Error(t("collections.import_invalid"));
      }
      const result = await apiJson<{ key: string; title: string }>("/fieldcollections/import", {
        method: "POST",
        body: JSON.stringify({ kind: parsed.kind, key: parsed.key, title: parsed.title, fields: parsed.fields }),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("collections.import_done", { name: result.title || result.key }), "success");
      notifyTreeChanged();
      if (embedded) {
        onCreated?.(result.key);
      } else {
        openTab({ kind: "fieldcollections", title: result.title || result.key, ref: result.key });
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: () => void discard(),
      exportCollection: () => void exportCollection(),
      importCollection: () => importInputRef.current?.click(),
      reloadCollection: () => void reloadCollection(),
      busy,
      canDelete: !isNew,
      dirty: dirtyLocal,
    });
  });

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
      Object.assign(definition, ruleDefinition(field.type, field));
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
    try {
      const definition = buildDefinition();
      if (isNew) {
        const created = await createFieldCollection(csrfToken ?? "", { key, title, group_name: group, icon, fields: definition });
        setDirty(activeKey, false); setDirtyLocal(false);
        notifyTreeChanged();
        if (embedded) {
          onCreated?.(created.key);
        } else {
          openTab({ kind: "fieldcollections", title: created.title || created.key, ref: created.key });
          forceClose(activeKey);
        }
      } else {
        const updated = await updateFieldCollection(csrfToken ?? "", collectionKey, { title, group_name: group, icon, fields: definition });
        setDirty(activeKey, false); setDirtyLocal(false);
        notifyTreeChanged();
        if (!embedded) openTab({ kind: "fieldcollections", title: updated.title || updated.key, ref: updated.key });
        useToastStore.getState().push(t("collections.saved"), "success");
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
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
    if (embedded) {
      setReloadNonce((current) => current + 1);
      return;
    }
    forceClose(activeKey);
  };

  const remove = async () => {
    const confirmed = await uiConfirmDelete(t("collections.delete_confirm", { collectionKey: collectionKey }), t("collections.delete_title"));
    if (!confirmed) {
      return;
    }
    setBusy(true);
    try {
      await deleteFieldCollection(csrfToken ?? "", collectionKey);
      notifyTreeChanged();
      if (embedded) {
        onDeleted?.();
      } else {
        openTab({ kind: "fieldcollections", title: t("collections.title"), ref: "" });
        forceClose(activeKey);
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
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
        <ClassLayoutEditor
          className={title}
          classKey={key}
          groupName={group}
          icon={icon}
          kindLabel="Feldsammlung"
          keyEditable={isNew}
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
            if (patch.groupName !== undefined) setGroup(patch.groupName);
            if (patch.icon !== undefined) setIcon(patch.icon);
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
      {embedded && (
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importCollectionFile(file);
          }}
        />
      )}
      {!embedded && (
      <ActionFooter label={t("collections.actions")} info={<>
          <button
            type="button"
            className="document-footer-reload"
            aria-label={t("common.reload")}
            title={t("common.reload")}
            disabled={busy}
            onClick={() => void reloadCollection()}
          >
            <Icon name="refresh" aria-hidden />
          </button>
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={busy}
            items={[
              { label: t("collections.export"), icon: "download", disabled: isNew, onClick: () => void exportCollection() },
              { label: t("collections.import"), icon: "upload", disabled: busy, onClick: () => importInputRef.current?.click() },
            ]}
          />
          <strong>{title || key || t("collections.new")}</strong>
          {isDirty && <span>{t("common.unsaved")}</span>}
        </>}>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importCollectionFile(file);
            }}
          />
          <button type="button" disabled={busy} onClick={() => void save()}>
            {t("common.save")}
          </button>
          {!isNew && (
            <StudioButton variant="danger" disabled={busy} onClick={() => void remove()}>
              {t("common.delete")}
            </StudioButton>
          )}
          <StudioButton variant="danger" disabled={busy} onClick={() => void discard()}>
            {t("common.discard")}
          </StudioButton>
      </ActionFooter>
      )}
    </div>
  );
}
