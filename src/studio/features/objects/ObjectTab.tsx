import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import * as api from "../../../api/endpoints";
import { listFieldCollections, type FieldCollection } from "../../../api/fieldcollections";
import { listLanguages } from "../../../api/languages";
import { listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import { listTranslations } from "../../../api/translations";
import type { Class, ClassField, ClassLayoutNode, ObjectDetail, ObjectNode, Version } from "../../../api/types";
import { EditLockBanner } from "../../EditLockBanner";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { useSdkStore, type ModuleEditorActionSpec } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { locateInTree as locateElement } from "../../tree/locate";
import { ActionFooter } from "../../ui/ActionFooter";
import { EditorShell } from "../../ui/EditorShell";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { FooterMoreMenu, type FooterMoreMenuItem } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { ReloadButton } from "../../ui/ReloadButton";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { PublishActions } from "../../ui/PublishActions";
import { StudioButton } from "../../ui/StudioButton";
import { StudioField, StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { useAdminModeStore } from "../../ui/adminModeStore";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useEditLock } from "../../useEditLock";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { useTabPanel } from "../../workspace/useTabPanel";
import { useTabTitle } from "../../workspace/useTabTitle";
import { ObjectVersionsPanel } from "../versions/VersionHistoryPanel";
import { ObjectCompleteness } from "./ObjectCompleteness";
import { ObjectGridTab } from "./ObjectGridTab";
import { ObjectLayout } from "./ObjectLayout";
import {
  buildInheritedOverrides,
  buildObjectData,
  removeInheritedOverride,
  type LocalizedData,
} from "./objectData";
import {
  flattenData,
  flattenLocalized,
  translateLayoutText,
} from "./objectFieldValues";
import { InheritanceContext, type InheritanceControls } from "./objectInheritance";
import { workingData } from "./objectWorkingData";
import { onObjectWithdrawn } from "./withdrawObject";

type ObjectPanel = "edit" | "versionen" | ExtrasSection;

function objectPanels(t: (text: string) => string): SectionNavItem<ObjectPanel>[] {
  return [
    { key: "edit", label: t("common.edit"), icon: "edit" },
    { key: "eigenschaften", label: t("extras.properties"), icon: "tune" },
    { key: "versionen", label: t("documents.versions"), icon: "history" },
    { key: "zeitplan", label: t("extras.schedule"), icon: "schedule" },
    { key: "abhaengigkeiten", label: t("extras.dependencies"), icon: "account_tree" },
    { key: "notizen", label: t("extras.notes"), icon: "notes" },
    { key: "tags", label: t("extras.tags"), icon: "sell" },
  ];
}

interface Props {
  objectId: number; // 0 creates a new object
}

interface FormState {
  key: string;
  kind: "folder" | "object";
  className: string;
  parent: string;
  data: Record<string, string>; // field name -> raw input (non-localized)
}

export function ObjectTab({ objectId }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const canAdminMode = useAuthStore((state) => state.hasPermission("objects.admin_mode"));
  const adminMode = useAdminModeStore((state) => state.on);
  const setAdminMode = useAdminModeStore((state) => state.set);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const isDirty = useTabsStore((state) => state.tabs.some((tab) => tab.key === state.activeKey && tab.dirty));
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);
  const editLock = useEditLock("object", objectId);
  // Staged properties flush inside the object save (same dirty +
  // versioning flow as fields — no separate save button).
  const propertiesSaveRef = useRef<(() => Promise<void>) | null>(null);
  const onPropertiesDirtyChange = useCallback((dirty: boolean) => {
    if (dirty) setDirty(activeKey, true);
  }, [setDirty, activeKey]);

  const [state, setState] = useState<FormState>({
    key: "",
    kind: "object",
    className: "",
    parent: "",
    data: {},
  });

  const [, setTranslationError] = useState<string | null>(null);
  // Folder view: host element of the action footer below the panel.
  const [folderFooterHost, setFolderFooterHost] = useState<HTMLElement | null>(null);
  const [detail, setDetail] = useState<ObjectDetail | null>(null);
  useTabTitle("object", objectId, detail?.object.id === objectId ? detail.object.path : undefined);
  const [folders, setFolders] = useState<{ id: number; path: string }[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [collections, setCollections] = useState<FieldCollection[]>([]);
  const [optionLists, setOptionLists] = useState<SelectOptionList[]>([]);
  const [languages, setLanguages] = useState<{ code: string; name: string; is_default: boolean }[]>([]);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("");
  const [localizedData, setLocalizedData] = useState<LocalizedData>({});
  const [ownOverrides, setOwnOverrides] = useState<Record<string, unknown>>({});
  const [changedOverrides, setChangedOverrides] = useState<Record<string, string[]>>({});
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [baseVersion, setBaseVersion] = useState(0);
  const [published, setPublished] = useState(false);

  const [busy, setBusy] = useState(false);
  const [activePanel, setActivePanel] = useTabPanel<ObjectPanel>("object", objectId, "edit");
  const [propertiesNonce, setPropertiesNonce] = useState(0);

  useEffect(() => {
    void api
      .listClasses()
      .then(setClasses)
      .catch((err) => pushErrorToast(messageOf(err)));
    // Field collections drive the 'fieldcollection' entry editors.
    void listFieldCollections()
      .then(setCollections)
      .catch(() => setCollections([]));
    void listSelectOptions()
      .then(setOptionLists)
      .catch(() => setOptionLists([]));
    // Folder list for the parent selector (loaded once; refresh happens
    // when the tab is reopened).
    const collectFolders = async () => {
      const roots = await api.listRoots();
      const found: { id: number; path: string }[] = [];
      const walk = async (nodes: ObjectNode[]) => {
        for (const node of nodes) {
          if (node.type === "folder") {
            found.push({ id: node.id, path: node.path });
            walk(await api.listChildren(node.id));
          }
        }
      };
      await walk(roots);
      setFolders(found);
    };
    void collectFolders().catch(() => {
      // The tree still works; the selector just stays empty.
    });
    void listLanguages()
      .then((loaded) => {
        const active = loaded.filter((language) => language.active);
        setLanguages(active);
        const preferred = active.find((language) => language.is_default) ?? active[0];
        if (preferred) {
          setSelectedLanguage((current) => current || preferred.code);
        }
      })
      .catch(() => {
        // Without configured languages localized fields fall back to "de".
        setSelectedLanguage((current) => current || "de");
      });
  }, []);

  useEffect(() => {
    if (!selectedLanguage) {
      return;
    }
    let active = true;
    setTranslations({});
    setTranslationError(null);
    void listTranslations(selectedLanguage, "studio")
      .then((rows) => {
        if (active) {
          setTranslations(Object.fromEntries(rows.map((row) => [row.key, row.text])));
        }
      })
      .catch((err) => {
        if (active) {
          setTranslationError(messageOf(err));
        }
      });
    return () => {
      active = false;
    };
  }, [selectedLanguage]);

  const load = useCallback(async (): Promise<boolean> => {
    if (objectId === 0) {
      return false;
    }
    return api
      .getObject(objectId)
      .then((loaded) => {
        setDetail(loaded);
        const object = loaded.object;
        const latest = loaded.versions[0];
        setBaseVersion(latest ? latest.number : 0);
        setPublished(object.published);
        const values = workingData(loaded);
        setOwnOverrides(loaded.inheritance?.overrides ?? {});
        setChangedOverrides({});
        setState({
          key: object.key,
          kind: object.type,
          className: loaded.class_name ?? "",
          parent: object.parent_id ? String(object.parent_id) : "",
          data: flattenData(loaded.class_definition, values),
        });
        setLocalizedData(flattenLocalized(loaded.class_definition, values));
        return true;
      })
      .catch((err) => { pushErrorToast(messageOf(err)); return false; });
  }, [objectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The reload button drops unsaved input (it asks before).
  const reload = async () => {
    if (await load()) {
      setPropertiesNonce((current) => current + 1);
      setDirty(activeKey, false);
    }
  };

  // Withdrawn from a menu: unsaved input stays and continues on the new version.
  useEffect(() => onObjectWithdrawn(objectId, () => {
    const unsaved = useTabsStore.getState().tabs.some((tab) => tab.kind === "object" && tab.ref === objectId && tab.dirty);
    if (!unsaved) {
      void load();
      return;
    }
    void api.getObject(objectId).then((loaded) => {
      setDetail(loaded);
      setBaseVersion(loaded.versions[0]?.number ?? 0);
      setPublished(loaded.object.published);
    }).catch((err) => pushErrorToast(messageOf(err)));
  }), [objectId, load]);

  const selectedClass = objectId === 0 ? classes.find((candidate) => candidate.name === state.className) : undefined;
  const definition = detail?.class_definition ?? selectedClass?.definition ?? null;
  const layout: ClassLayoutNode[] =
    definition?.layout ?? definition?.fields.map((field) => ({ type: "field", field: field.name })) ?? [];

  const update = (patch: Partial<FormState>) => {
    setState((current) => ({ ...current, ...patch }));
    setDirty(activeKey, true);
  };

  const setField = (field: ClassField, value: string) => {
    setState((current) => ({
      ...current,
      data: { ...current.data, [field.name]: value },
    }));
    setDirty(activeKey, true);
  };

  const buildData = (): Record<string, unknown> => buildObjectData(definition, state.data, localizedData);

  // The state of the editor for the comparison, with all languages. The
  // versions of an inheriting object hold only its own values.
  const versionData = useMemo(() => activePanel !== "versionen" ? {}
    : detail?.inheritance ? ownOverrides
    : buildObjectData(definition, state.data, localizedData), [activePanel, detail, ownOverrides, definition, state.data, localizedData]);

  // setLocalizedField updates one language of one localized field.
  const setLocalizedField = (field: ClassField, language: string, value: string) => {
    setLocalizedData((current) => ({
      ...current,
      [field.name]: { ...(current[field.name] ?? {}), [language]: value },
    }));
    setDirty(activeKey, true);
  };

  const inheritanceControls: InheritanceControls | null = detail?.inheritance ? {
    hasOwn: (field, language) => {
      if (changedOverrides[field.name]?.includes(field.localized ? language : "")) return true;
      if (!Object.prototype.hasOwnProperty.call(ownOverrides, field.name)) return false;
      const value = ownOverrides[field.name];
      return !field.localized || value === null ||
        (typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, language));
    },
    wholeNull: (field) => field.localized === true && ownOverrides[field.name] === null,
    origin: (field, language) => {
      const origin = detail.inheritance?.origins[field.name];
      const source = field.localized ? origin?.languages?.[language] ?? origin?.object_id : origin?.object_id;
      return source === objectId ? undefined : source;
    },
    reset: (field, language) => {
      const wholeField = field.localized && ownOverrides[field.name] === null;
      setOwnOverrides((current) => removeInheritedOverride(current, field, language));
      setChangedOverrides((current) => {
        const next = { ...current };
        if (wholeField || !field.localized) delete next[field.name];
        else {
          next[field.name] = (next[field.name] ?? []).filter((entry) => entry !== language);
          if (next[field.name].length === 0) delete next[field.name];
        }
        return next;
      });
      const parent = detail.inheritance?.parent_data;
      if (field.localized) {
        const parentValues = flattenLocalized(definition, parent)[field.name] ?? {};
        setLocalizedData((current) => ({
          ...current,
          [field.name]: wholeField ? parentValues : { ...current[field.name], [language]: parentValues[language] ?? "" },
        }));
      } else {
        const value = flattenData(definition, parent)[field.name] ?? "";
        setState((current) => ({ ...current, data: { ...current.data, [field.name]: value } }));
      }
      setDirty(activeKey, true);
    },
  } : null;

  const storeDraft = (base: number) => detail?.inheritance && definition
    ? api.saveInheritedObject(csrfToken ?? "", objectId,
        buildInheritedOverrides(definition, state.data, localizedData, ownOverrides, changedOverrides), base)
    : api.saveObject(csrfToken ?? "", objectId, buildData(), base);

  // reloadDetail takes over the stored state after saving or restoring.
  const reloadDetail = async () => {
    const refreshed = await api.getObject(objectId);
    setDetail(refreshed);
    setOwnOverrides(refreshed.inheritance?.overrides ?? {});
    setChangedOverrides({});
    setBaseVersion(refreshed.versions[0]?.number ?? 0);
    setPublished(refreshed.object.published);
    setState((current) => ({
      ...current,
      data: flattenData(refreshed.class_definition, workingData(refreshed)),
    }));
    setLocalizedData(flattenLocalized(refreshed.class_definition, workingData(refreshed)));
    return refreshed;
  };

  // save stores a draft version and returns its number (null: not saved).
  const save = async (): Promise<number | null> => {
    setBusy(true);
    try {
      if (propertiesSaveRef.current) {
        await propertiesSaveRef.current();
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
      return null;
    }
    try {
      if (objectId === 0) {
        const created = await api.createObject(csrfToken ?? "", {
          kind: state.kind,
          key: state.key,
          parent_id: state.parent ? Number(state.parent) : null,
          class: state.kind === "object" ? state.className : undefined,
          data: state.kind === "object" ? buildData() : undefined,
        });
        setDirty(activeKey, false);
        forceClose(activeKey);
        openObjectTab(created.id, created.path);
        // Tell the trees to reload so the new node appears.
        window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
        return null;
      }
      const result = await storeDraft(baseVersion);
      useToastStore.getState().push(
        result.skipped_duplicate
          ? t("objects.no_changes")
          : t("objects.version_saved", { version: result.version }),
        "success",
      );
      const refreshed = await reloadDetail();
      setDirty(activeKey, false);
      return refreshed.versions[0]?.number ?? 0;
    } catch (err) {
      pushErrorToast(messageOf(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const publish = async (action: "publish" | "unpublish") => {
    // Both include what is in the form, like for pages.
    let version = baseVersion;
    if (isDirty) {
      const saved = await save();
      if (saved === null) return;
      version = saved;
    }
    setBusy(true);
    try {
      const result =
        action === "publish"
          ? await api.publishObject(csrfToken ?? "", objectId, version)
          : await api.unpublishObject(csrfToken ?? "", objectId, version);
      useToastStore.getState().push(
        action === "publish"
          ? t("objects.published_version", { version: result.version })
          : t("objects.withdrawn_version", { version: result.version }),
        "success",
      );
      if (action === "unpublish") {
        setPublished(false);
        setBaseVersion(result.version);
        // The server continues with the published content. Store the draft
        // of the editor again; equal content adds no version.
        setDirty(activeKey, true);
        await storeDraft(result.version);
        setDirty(activeKey, false);
      }
      const refreshed = await api.getObject(objectId);
      setDetail(refreshed);
      setBaseVersion(refreshed.versions[0]?.number ?? 0);
      setPublished(refreshed.object.published);
      if (refreshed.inheritance) {
        setOwnOverrides(refreshed.inheritance.overrides);
        setChangedOverrides({});
        setState((current) => ({ ...current, data: flattenData(refreshed.class_definition, refreshed.inheritance?.effective_data) }));
        setLocalizedData(flattenLocalized(refreshed.class_definition, refreshed.inheritance.effective_data));
      }
      // Publish state changes matter for the tree markers.
      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (version: Version) => {
    setBusy(true);
    try {
      const result = await api.restoreObject(csrfToken ?? "", objectId, version.number);
      useToastStore.getState().push(t("objects.version_restored", { number: version.number, version: result.version }), "success");
      await reloadDetail();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const openObjectTab = (id: number, path: string) => {
    openTab({ kind: "object", title: path, ref: id });
  };

 // ID jumper + locate (editor-style, same widget as the document
  // editor): editing the ID opens that object; the locate button
  // asks the object tree to expand and highlight this node.
  const jumpToID = (target: number) => {
    openObjectTab(target, `ID ${target}`);
  };
  const locateInTree = () => locateElement("object", objectId);

  // Bundle editor actions (declarative integration + native SDK):
  // the footer renders one button per registration; endpoints and
  // logic stay in the bundle.
  // NOTE: never filter inside a zustand selector — filter() returns
  // a new array on every access, which re-renders forever (React
  // error #185). Select the stable array and memoize the filter.
  const allEditorActions = useSdkStore((state) => state.editorActions);
  const editorActions = useMemo(
    () => allEditorActions.filter((spec) => spec.kind === "object"),
    [allEditorActions],
  );
  const runEditorAction = async (spec: ModuleEditorActionSpec) => {
    if (objectId === 0) return;
    await spec.action({
      id: objectId,
      key: detail?.object.key ?? state.key,
      path: detail?.object.path ?? state.key,
      type: detail?.object.type ?? "object",
    });
  };

  const isCreate = objectId === 0;
  const versions = detail?.versions ?? [];
  const localizedFields = definition?.fields.filter((field) => field.localized) ?? [];

  // Folders have no form: they show their contained objects as a
  // scoped grid (the same parent-scoped grid as the "open object
  // grid" tree action). Extras stay available via panels.
  if (!isCreate && detail?.object.type === "folder") {
    return (
      <div className="object-tab">
        <div className="document-tab-head">
          <SectionSubnav
            items={objectPanels(t)}
            activeKey={activePanel}
            onSelect={setActivePanel}
            ariaLabel={t("objects.sections")}
            controlsId="object-panel-content"
          />
          <ElementIdJump
            kind="object"
            elementId={objectId}
            path={detail.object.path}
            onJump={jumpToID}
            onLocate={locateInTree}
          />
        </div>
        <div className="object-panel-content">
          <div className="studio-toast-host" data-studio-toast-host="active" aria-hidden />
          
          

          {editLock.foreignHolder && <EditLockBanner holder={editLock.foreignHolder} onTakeover={editLock.takeover} />}
          <div id="object-panel-content" role="tabpanel">
          {adminMode && <p className="hint object-admin-mode" role="status"><Icon name="admin_panel_settings" aria-hidden /> {t("objects.admin_mode_banner")}</p>}
            {activePanel === "edit" && (
              <ObjectGridTab folderId={objectId} embedded footerHost={folderFooterHost} />
            )}
            {(activePanel === "eigenschaften" || activePanel === "tags" || activePanel === "notizen" ||
              activePanel === "abhaengigkeiten" || activePanel === "zeitplan") && (
              <ElementExtras kind="object" id={detail.object.id} section={activePanel} onPropertiesDirtyChange={onPropertiesDirtyChange} propertiesSaveRef={propertiesSaveRef} />
            )}
            {activePanel === "versionen" && (
              <p className="hint">{t("objects.folder_no_versions")}</p>
            )}
          </div>
        </div>
        <div ref={setFolderFooterHost} />
      </div>
    );
  }

  const moreItems: FooterMoreMenuItem[] = [
    ...(!isCreate && editorActions.length > 0
      ? [{
          label: t("documents.ai_menu"),
          icon: "auto_awesome",
          children: editorActions.map((spec) => ({
            label: spec.label,
            icon: spec.icon ?? "extension",
            onClick: () => void runEditorAction(spec),
          })),
        }]
      : []),
    ...(canAdminMode
      ? [{
          label: adminMode ? t("objects.admin_mode_off") : t("objects.admin_mode_on"),
          icon: adminMode ? "lock" : "admin_panel_settings",
          onClick: () => setAdminMode(!adminMode),
        }]
      : []),
  ];

  return (
    <EditorShell className="object-tab" header={<>
      {!isCreate && (
        <div className="document-tab-head">
          <SectionSubnav
            items={objectPanels(t)}
            activeKey={activePanel}
            onSelect={setActivePanel}
            ariaLabel={t("objects.sections")}
            controlsId="object-panel-content"
          />
          <ElementIdJump
            kind="object"
            elementId={objectId}
            path={detail?.object.path}
            onJump={jumpToID}
            onLocate={locateInTree}
          />
        </div>
      )}
    </>} footer={<>
      <ActionFooter
        label={t("objects.actions")}
        info={<>
          {!isCreate && <ReloadButton disabled={busy} dirty={isDirty} onReload={reload} />}
          {moreItems.length > 0 && <FooterMoreMenu label={t("documents.more")} disabled={busy} items={moreItems} />}
          {!isCreate && (
            <ObjectCompleteness
              entries={detail?.completeness ?? []}
              labelOf={(name) => {
                const field = definition?.fields.find((candidate) => candidate.name === name);
                return field ? translateLayoutText(field.title_key, field.title || field.name, translations) : name;
              }}
            />
          )}
          <strong className="studio-action-path" title={detail?.object.path ?? state.key}>
            {detail?.object.path ?? (state.key || (isCreate ? t("objects.new_node") : t("objects.fallback_title")))}
          </strong>
          {localizedFields.length > 0 && (
            <LanguagePicker
              compact
              value={selectedLanguage}
              onChange={setSelectedLanguage}
              languages={languages.map((language) => ({
                code: language.code,
                name: language.name,
                is_default: language.is_default,
                active: true,
                fallbacks: [],
                is_mandatory: false,
              }))}
              presets={[]}
              filterable={false}
              ariaLabel={t("objects.language_selector")}
            />
          )}
          {published && <span className="document-published">{t("objects.published_suffix")}</span>}
          {isDirty && <span>{t("objects.unsaved_suffix")}</span>}
        </>}
      >
        {isCreate ? (
          <StudioButton icon="save" variant="primary" disabled={busy} onClick={() => void save()}>{t("common.create")}</StudioButton>
        ) : (
          <PublishActions
            disabled={busy}
            save={{ label: t("documents.save_draft"), onClick: () => void save() }}
            publish={{ label: t("documents.save_and_publish"), onClick: () => void publish("publish") }}
            menuLabel={t("documents.more_publish_actions")}
            items={published ? [{ label: t("tree.unpublish"), icon: "unpublished", onClick: () => void publish("unpublish") }] : []}
          />
        )}
      </ActionFooter>
    </>}>
      <div className="object-panel-content">
        
        
        
        {editLock.foreignHolder && <EditLockBanner holder={editLock.foreignHolder} onTakeover={editLock.takeover} />}
        <div id="object-panel-content" role="tabpanel">
          {adminMode && <p className="hint object-admin-mode" role="status"><Icon name="admin_panel_settings" aria-hidden /> {t("objects.admin_mode_banner")}</p>}
        <div hidden={activePanel !== "edit"}>
        {isCreate && <h2>{t("objects.new_node")}</h2>}
        {isCreate && (
          <>
            <label>
              {t("common.type")}
              <StudioSelect
                value={state.kind}
                onChange={(selectedValue) => update({ kind: selectedValue as "folder" | "object" })}
                options={[
                  { value: "folder", label: t("objects.type_folder") },
                  { value: "object", label: t("objects.type_object") },
                ]}
              />
            </label>
            <label>
              {t("objects.parent_folder")}
              <StudioSelect value={state.parent} onChange={(selectedValue) => update({ parent: selectedValue })}
                options={[
                  { value: "", label: t("objects.root_option") },
                  ...folders.map(folder => ({ value: String(folder.id), label: folder.path })),
                ]}
              />
            </label>
          </>
        )}

        {isCreate && state.kind === "object" && (
          <>
              <label>
                {t("objects.class_label")}
                <StudioSelect
                  value={state.className}
                  onChange={(selectedValue) => {
                    update({ className: selectedValue, data: {} });
                    setLocalizedData({});
                  }}
                  options={[
                    { value: "", label: t("common.select_placeholder") },
                    ...classes.map(({ name }) => ({ value: name, label: name })),
                  ]}
                />
              </label>
            <StudioField label={t("objects.key")} required>
              <StudioInput value={state.key} onChange={(event) => update({ key: event.target.value })} required />
            </StudioField>
          </>
        )}

        {definition && (!isCreate || state.kind === "object") && (
          <fieldset className="object-fields" disabled={busy && !!detail?.inheritance}>
            <InheritanceContext.Provider value={inheritanceControls}>
              <ObjectLayout
                nodes={layout}
                fields={definition.fields}
                collections={collections}
          optionLists={optionLists}
                          translations={translations}
                selectedLanguage={selectedLanguage}
                data={state.data}
                localizedData={localizedData}
                onChange={(field, value) => {
                  if (detail?.inheritance) {
                    const language = field.localized ? selectedLanguage : "";
                    setChangedOverrides((current) => ({
                      ...current, [field.name]: [...new Set([...(current[field.name] ?? []), language])],
                    }));
                  }
                  if (field.localized) {
                    setLocalizedField(field, selectedLanguage, value);
                  } else {
                    setField(field, value);
                  }
                }}
              />
            </InheritanceContext.Provider>
          </fieldset>
        )}
        </div>
        {!isCreate && detail && (
          <>
            {(activePanel === "eigenschaften" || activePanel === "tags" || activePanel === "notizen" ||
              activePanel === "abhaengigkeiten" || activePanel === "zeitplan") && (
              <ElementExtras key={`${activePanel}:${propertiesNonce}`} kind="object" id={detail.object.id} section={activePanel} onPropertiesDirtyChange={onPropertiesDirtyChange} propertiesSaveRef={propertiesSaveRef} />
            )}
          </>
        )}
        {!isCreate && activePanel === "versionen" && (
          <ObjectVersionsPanel
            objectId={objectId}
            versions={versions}
            fields={detail?.class_definition?.fields ?? []}
            currentData={versionData}
            onRestore={(version) => void restore(version)}
            onDeleted={(number) => setDetail((current) => current && { ...current, versions: current.versions.filter((version) => version.number !== number) })}
            busy={busy}
          />
        )}
        </div>
      </div>
    </EditorShell>
  );
}
