// Class tab: edit field definitions and the object form layout without
// changing the stored shape of object data.
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import * as api from "../../../api/endpoints";
import { listFieldCollections } from "../../../api/fieldcollections";
import type { Class, ClassLayoutNode } from "../../../api/types";
import type { FieldType } from "../../../api/endpoints";
import { useAuthStore } from "../../auth/authStore";
import { useTabsStore } from "../../workspace/tabsStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { useOpenTab } from "../../workspace/tabRoutes";
import { ClassLayoutEditor } from "./ClassLayoutEditor";
import type { EditableField } from "./FieldInspector";
import { collectLocalizedLayoutFields, fieldEdits, toDefinition, toEditable } from "./classFields";
import { uiConfirm } from "../../ui/dialogs";
import { ActionFooter } from "../../ui/ActionFooter";
import { apiFetch, apiJson } from "../../../api/client";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { downloadFrom } from "../../shared/download";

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
    toEditable({ name: "title", type: "input", required: true, localized: true }),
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
      await downloadFrom(`/classes/${classId}/export`, `${classKey || name || "class"}.json`, csrfToken ?? "");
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

  const touch = () => {
    setDirty(activeKey, true);
    setDirtyLocal(true);
  };

  const { patchField, removeField, addField } = fieldEdits(fields, setFields, setLayout, touch);

  const buildDefinition = () => ({
    name: classId === 0 ? name : undefined,
    allow_inheritance: allowInheritance,
    fields: fields.map((field) => ({ ...toDefinition(field), ...(field.localized && { localized: true }) })),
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
              <StudioButton disabled={busy} onClick={() => void save(true)}>
                {t("classes.save_anyway")}
              </StudioButton>
              <StudioButton disabled={busy} onClick={() => setDataLoss(null)}>
                {t("common.cancel")}
              </StudioButton>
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
          <StudioButton variant="danger" disabled={busy} onClick={() => void discard()}>
            {t("common.discard")}
          </StudioButton>
          <StudioButton variant="primary" disabled={busy} onClick={() => void save()}>
            {t("common.save")}
          </StudioButton>
      </ActionFooter>
      )}
    </div>
  );
}
