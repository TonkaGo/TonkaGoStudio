// Class tab: edit field definitions and the object form layout without
// changing the stored shape of object data.
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import * as api from "../../../api/endpoints";
import { listFieldCollections } from "../../../api/fieldcollections";
import type { Class, ClassField, ClassLayoutNode } from "../../../api/types";
import type { FieldType } from "../../../api/endpoints";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { useOpenTab } from "../../workspace/tabRoutes";
import { ClassLayoutEditor, type EditableField } from "./ClassLayoutEditor";
import { editableRules, noRules, ruleDefinition } from "./fieldRules";
import { uiConfirm } from "../../ui/dialogs";
import { ActionFooter } from "../../ui/ActionFooter";
import { apiFetch, apiJson } from "../../../api/client";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

interface Props {
  classId: number;
  embedded?: boolean;
  onActions?: (actions: ClassTabActions | null) => void;
  onCreated?: (id: number) => void; // 0 creates a new class
}

interface DataLossChange {
  kind: string;
  old_name: string;
  reason: string;
}

export interface ClassTabActions {
  save: () => void;
  discard: () => void;
  exportClass: () => void;
  importClass: () => void;
  reloadClass: () => void;
  created?: (id: number) => void;
  busy: boolean;
  dirty: boolean;
}

export function ClassTab({ classId, embedded, onActions, onCreated }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);

  const [name, setName] = useState("");
  const [group, setGroup] = useState("");
  const [icon, setIcon] = useState("");
  const [initialIcon, setInitialIcon] = useState("");
  const [dirtyLocal, setDirtyLocal] = useState(false);
  const [classKey, setClassKey] = useState("");
  const [allowInheritance, setAllowInheritance] = useState(false);
  const [inheritanceLocked, setInheritanceLocked] = useState(false);
  const [fields, setFields] = useState<EditableField[]>([
    {
      name: "title",
      type: "input",
      required: true,
      localized: true,
      locked: false,
      options: "",
    options_provider: "",
    max_items: 0,
    ...noRules,
      allowed_classes: "",
      allowed: "",
      allowed_asset_types: "",
      allowed_document_types: "",
      title: "",
      title_key: "",
      tooltip: "",
      tooltip_key: "",
      width: "",
    },
  ]);
  const [layout, setLayout] = useState<ClassLayoutNode[]>([
    { type: "localizedfields", title: t("schema.localizedfields"), children: [{ type: "field", field: "title" }] },
  ]);
  const [fieldTypes, setFieldTypes] = useState<FieldType[]>([]);
  const [classes, setClasses] = useState<Class[] | null>(null);
  const [collectionKeys, setCollectionKeys] = useState<string[]>([]);
  const [optionLists, setOptionLists] = useState<SelectOptionList[]>([]);
  const [busy, setBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === activeKey && tab.dirty));
  const [dataLoss, setDataLoss] = useState<DataLossChange[] | null>(null);

  useEffect(() => {
    void api
      .listFieldTypes()
      .then(setFieldTypes)
      .catch((err) => pushErrorToast(messageOf(err)));
    // Field collection keys feed the 'fieldcollection' suggestions.
    void listFieldCollections()
      .then((loaded) => setCollectionKeys(loaded.map((collection) => collection.key)))
      .catch(() => setCollectionKeys([]));
    void listSelectOptions()
      .then(setOptionLists)
      .catch(() => setOptionLists([]));
  }, []);

  useEffect(() => {
    void api
      .listClasses()
      .then((loaded) => {
        setClasses(loaded);
        const found = loaded.find((candidate) => candidate.id === classId);
        if (found) {
          const nextLayout =
            found.definition.layout ??
            found.definition.fields.map((field) => ({ type: "field" as const, field: field.name }));
          const localizedFields = collectLocalizedLayoutFields(nextLayout);
          setName(found.name);
          setGroup(found.group_name ?? "");
          setIcon(found.icon ?? "");
          setInitialIcon(found.icon ?? "");
          setClassKey(found.key ?? "");
          setAllowInheritance(found.definition.allow_inheritance === true);
          setInheritanceLocked(found.definition.allow_inheritance === true);
          setFields(
            found.definition.fields.map((field) =>
              toEditable({ ...field, localized: field.localized || localizedFields.has(field.name) }),
            ),
          );
          setLayout(nextLayout);
        }
      })
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [classId, reloadNonce]);

  const exportClass = async () => {
    try {
      const response = await apiFetch(`/classes/${classId}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${classKey || name || "class"}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importClassFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { kind?: string; key?: string; name?: string; group_name?: string; definition?: unknown };
      if (!parsed.definition || typeof parsed.definition !== "object") {
        throw new Error(t("classes.import_invalid"));
      }
      const result = await apiJson<{ id: number; key: string }>("/classes/import", {
        method: "POST",
        body: JSON.stringify({ kind: parsed.kind, key: parsed.key, name: parsed.name, group_name: parsed.group_name, definition: parsed.definition }),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("classes.import_done", { name: parsed.name ?? result.key }), "success");
      notifyTreeChanged();
      if (embedded) {
        onCreated?.(result.id);
      } else {
        openTab({ kind: "class", title: parsed.name ?? result.key, ref: result.id });
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const reloadClass = async () => {
    if (isDirty && !(await uiConfirm(t("classes.reload_confirm"), { title: t("common.reload"), confirmLabel: t("common.reload"), danger: true }))) {
      return;
    }
    setReloadNonce((current) => current + 1);
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: () => void discard(),
      exportClass: () => void exportClass(),
      importClass: () => importInputRef.current?.click(),
      reloadClass: () => void reloadClass(),
      created: (id: number) => onCreated?.(id),
      busy,
      dirty: dirtyLocal,
    });
  });

  const patchField = (index: number, patch: Partial<EditableField>) => {
    const oldName = fields[index]?.name;
    if (patch.name !== undefined && oldName && patch.name !== oldName) {
      setLayout((current) => renameLayoutField(current, oldName, patch.name ?? oldName));
    }
    setFields((current) => current.map((field, position) => (position === index ? { ...field, ...patch } : field)));
    setDirty(activeKey, true); setDirtyLocal(true);
  };

  const removeField = (fieldName: string) => {
    setFields((current) => current.filter((field) => field.name !== fieldName));
    setLayout((current) => removeLayoutField(current, fieldName));
    setDirty(activeKey, true); setDirtyLocal(true);
  };

  const addField = (type: string) => {
    const name = nextFieldName(fields);
    setFields((current) => [
      ...current,
      {
        name,
        type,
        required: false,
        localized: false,
        locked: false,
        options: "",
    options_provider: "",
    max_items: 0,
    ...noRules,
        allowed_classes: "",
        allowed: "",
        allowed_asset_types: "",
        allowed_document_types: "",
        title: "",
        title_key: "",
        tooltip: "",
        tooltip_key: "",
        width: "",
      },
    ]);
    setDirty(activeKey, true); setDirtyLocal(true);
    return name;
  };

  const buildDefinition = () => ({
    name: classId === 0 ? name : undefined,
    allow_inheritance: allowInheritance,
    fields: fields.map((field) => {
      const definition: ClassField = {
        name: field.name.trim(),
        type: field.type,
      };
      if (field.required) definition.required = true;
      if (field.localized) definition.localized = true;
      if (field.locked) definition.locked = true;
      const options = splitList(field.options);
      if (options.length > 0) definition.options = options;
      if (field.options_provider.trim() !== "") definition.options_provider = field.options_provider.trim();
      if (field.max_items && field.max_items > 0) definition.max_items = field.max_items;
      Object.assign(definition, ruleDefinition(field.type, field));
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

  const persistIcon = async (id: number) => {
    await apiFetch(`/classes/${id}/icon`, { method: "PUT", body: JSON.stringify({ icon }) }, csrfToken ?? "");
  };

  const save = async (confirmDataLoss = false) => {
    setBusy(true);
    setDataLoss(null);
    try {
      const definition = buildDefinition();
      if (classId === 0) {
        const created = await api.createClass(csrfToken ?? "", name, group, definition);
        if (icon) await persistIcon(created.id);
        useToastStore.getState().push(t("classes.created", { name: name }), "success");
        setDirty(activeKey, false); setDirtyLocal(false);
        notifyTreeChanged();
        if (embedded) {
          onCreated?.(created.id);
        } else {
          openTab({ kind: "class", title: name, ref: created.id });
        }
        return;
      }
      const result = await api.updateClassWithConfirmation(
        csrfToken ?? "",
        classId,
        definition,
        confirmDataLoss,
        name,
        group,
      );
      if (Array.isArray(result)) {
        setDataLoss(result);
        return;
      }
      if (icon !== initialIcon) {
        await persistIcon(classId);
        setInitialIcon(icon);
      }
      useToastStore.getState().push(t("classes.saved"), "success");
      setInheritanceLocked(allowInheritance);
      setDirty(activeKey, false); setDirtyLocal(false);
      notifyTreeChanged();
      if (!embedded) openTab({ kind: "class", title: name, ref: classId });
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
    useTabsStore.getState().forceClose(activeKey);
  };

  return (
    <div className="class-tab">
      <div className="class-panel-content">
        <ClassLayoutEditor
          className={name}
          classKey={classKey}
          groupName={group}
          icon={icon}
          fields={fields}
          fieldTypes={fieldTypes}
          classes={classes}
          collectionKeys={collectionKeys}
        optionLists={optionLists}
          layout={layout}
          allowInheritance={allowInheritance}
          inheritanceLocked={inheritanceLocked}
          onAllowInheritanceChange={(value) => {
            setAllowInheritance(value);
            setDirty(activeKey, true); setDirtyLocal(true);
          }}
          onClassChange={(patch) => {
            if (patch.name !== undefined) setName(patch.name);
            if (patch.groupName !== undefined) setGroup(patch.groupName);
            if (patch.icon !== undefined) setIcon(patch.icon);
            setDirty(activeKey, true); setDirtyLocal(true);
          }}
          onChange={(next) => {
            setLayout(next);
            const previousLocalized = collectLocalizedLayoutFields(layout);
            const nextLocalized = collectLocalizedLayoutFields(next);
            setFields((current) =>
              current.map((field) => {
                if (!previousLocalized.has(field.name) && !nextLocalized.has(field.name)) {
                  return field;
                }
                const localized = nextLocalized.has(field.name);
                return field.localized === localized ? field : { ...field, localized };
              }),
            );
            setDirty(activeKey, true); setDirtyLocal(true);
          }}
          onAddField={addField}
          onPatchField={patchField}
          onRemoveField={removeField}
        />
        {dataLoss && (
          <div className="data-loss" role="alert">
            <p>{t("classes.data_loss_intro")}</p>
            <ul>
              {dataLoss.map((change, index) => (
                <li key={index}>
                  <strong>{change.old_name}</strong> (
                  {change.kind === "removed"
                    ? t("classes.change_removed")
                    : change.kind === "localized_changed"
                      ? t("classes.change_localized")
                      : t("classes.change_type")}
                  ):{" "}
                  {change.reason}
                </li>
              ))}
            </ul>
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => void save(true)}>
                {t("classes.save_anyway")}
              </button>
              <button type="button" disabled={busy} onClick={() => setDataLoss(null)}>
                {t("common.cancel")}
              </button>
            </div>
          </div>
        )}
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
            if (file) void importClassFile(file);
          }}
        />
      )}
      {!embedded && (
      <ActionFooter label={t("classes.actions")} info={<>
          <button
            type="button"
            className="document-footer-reload"
            aria-label={t("common.reload")}
            title={t("common.reload")}
            disabled={busy}
            onClick={() => void reloadClass()}
          >
            <Icon name="refresh" aria-hidden />
          </button>
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={busy}
            items={[
              { label: t("classes.export"), icon: "download", disabled: classId === 0, onClick: () => void exportClass() },
              { label: t("classes.import"), icon: "upload", disabled: busy, onClick: () => importInputRef.current?.click() },
            ]}
          />
          <strong>{classId === 0 ? name || t("classes.new") : name}</strong>
        </>}>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importClassFile(file);
            }}
          />
          <button type="button" disabled={busy} onClick={() => void save()}>
            {t("common.save")}
          </button>
          <StudioButton variant="danger" disabled={busy} onClick={() => void discard()}>
            {t("common.discard")}
          </StudioButton>
      </ActionFooter>
      )}
    </div>
  );
}

export function toEditable(field: ClassField): EditableField {
  return {
    name: field.name,
    type: field.type,
    required: field.required ?? false,
    localized: field.localized ?? false,
    locked: field.locked ?? false,
    options: (field.options ?? []).join(", "),
    options_provider: field.options_provider ?? "",
    max_items: field.max_items ?? 0,
    ...editableRules(field),
    allowed_classes: (field.allowed_classes ?? []).join(", "),
    allowed: (field.allowed ?? []).join(", "),
    allowed_asset_types: (field.allowed_asset_types ?? []).join(", "),
    allowed_document_types: (field.allowed_document_types ?? []).join(", "),
    title: field.title ?? "",
    title_key: field.title_key ?? "",
    tooltip: field.tooltip ?? "",
    tooltip_key: field.tooltip_key ?? "",
    width: field.width ?? "",
  };
}

export function renameLayoutField(layout: ClassLayoutNode[], oldName: string, newName: string): ClassLayoutNode[] {
  return layout.map((node) => ({
    ...node,
    field: node.field === oldName ? newName : node.field,
    children: node.children ? renameLayoutField(node.children, oldName, newName) : undefined,
  }));
}

export function removeLayoutField(layout: ClassLayoutNode[], fieldName: string): ClassLayoutNode[] {
  return layout.flatMap((node) => {
    if (node.type === "field" && node.field === fieldName) {
      return [];
    }
    return [{
      ...node,
      children: node.children ? removeLayoutField(node.children, fieldName) : undefined,
    }];
  });
}

function collectLocalizedLayoutFields(nodes: ClassLayoutNode[], inside = false): Set<string> {
  const fields = new Set<string>();
  for (const node of nodes) {
    const localized = inside || node.type === "localizedfields";
    if (localized && node.type === "field" && node.field) {
      fields.add(node.field);
    }
    for (const field of collectLocalizedLayoutFields(node.children ?? [], localized)) {
      fields.add(field);
    }
  }
  return fields;
}

export function nextFieldName(fields: EditableField[]): string {
  const names = new Set(fields.map((field) => field.name));
  let suffix = fields.length + 1;
  while (names.has(`feld_${suffix}`)) {
    suffix += 1;
  }
  return `feld_${suffix}`;
}

export function splitList(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}
