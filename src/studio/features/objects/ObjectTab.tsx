import { SplitButton } from "../../ui/SplitButton";
import { StudioButton } from "../../ui/StudioButton";
import { workingData } from "./objectWorkingData";
import { StudioCheckbox, StudioField, StudioInput, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
// Object tab of the TonkaGo-Studio: create (ref 0) or edit an object with
// a form generated from the class definition, versioned saving, publish
// actions and the version history with restore.
import { useT } from "../../i18n";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildWysiwygEditor } from "../../wysiwyg";
import { resolveDroppedLink } from "../documents/linkDrop";

import * as api from "../../../api/endpoints";
import { listFieldCollections, type FieldCollection } from "../../../api/fieldcollections";
import { resolvedSelectOptions } from "../../../api/selectoptions";
import { listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import { listLanguages } from "../../../api/languages";
import { listTranslations } from "../../../api/translations";
import type { Class, ClassField, ClassLayoutNode, ObjectDetail, ObjectNode, Version } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabPanel } from "../../workspace/useTabPanel";
import { useTabsStore } from "../../workspace/tabsStore";
import { messageOf } from "../../shared/messages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useEditLock } from "../../useEditLock";
import { EditLockBanner } from "../../EditLockBanner";
import { ElementExtras, type ExtrasSection } from "../../ElementExtras";
import { buildInheritedOverrides, buildObjectData, parseCollectionEntries, parseMultiselectValue, removeInheritedOverride, type LocalizedData } from "./objectData";
import { editorKindOf, builtinKindOf } from "./fieldTypes";
import { useSdkStore, type ModuleEditorActionSpec } from "../../sdk/sdkStore";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { ElementIdJump } from "../../ui/ElementIdJump";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { ObjectGridTab } from "./ObjectGridTab";
import { ObjectCompleteness } from "./ObjectCompleteness";
import { ObjectVersionsPanel } from "../versions/VersionHistoryPanel";
import { ReferenceInput } from "../../ui/ReferenceInput";
import { CountryPicker } from "../../ui/CountryPicker";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { ActionFooter } from "../../ui/ActionFooter";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu, type FooterMoreMenuItem } from "../../ui/FooterMoreMenu";
import { ReloadButton } from "../../ui/ReloadButton";
import { isFieldLocked, useAdminModeStore } from "../../ui/adminModeStore";
import { collectionEntryString, flattenData, flattenLocalized, parseCollectionEntryValue, parseDateRangeValue, parseQuantityValue, sliderBoundsOf, translateLayoutText } from "./objectFieldValues";
import { EditorShell } from "../../ui/EditorShell";
import { locateInTree as locateElement } from "../../tree/locate";
export { collectionEntryString, parseCollectionEntryValue, parseDateRangeValue, parseQuantityValue, sliderBoundsOf } from "./objectFieldValues";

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

interface InheritanceControls {
  hasOwn: (field: ClassField, language: string) => boolean;
  wholeNull: (field: ClassField) => boolean;
  origin: (field: ClassField, language: string) => number | undefined;
  reset: (field: ClassField, language: string) => void;
}

const InheritanceContext = createContext<InheritanceControls | null>(null);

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
   ;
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
   ;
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
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  const restore = async (version: Version) => {
    setBusy(true);
   ;
    try {
      const result = await api.restoreObject(csrfToken ?? "", objectId, version.number);
      useToastStore.getState().push(t("objects.version_restored", { number: version.number, version: result.version }), "success");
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
    } catch (err) {
      pushErrorToast(messageOf(err));;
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
          <strong title={detail?.object.path ?? state.key}>
            {detail?.object.path ?? (state.key || (isCreate ? t("objects.new_node") : t("objects.fallback_title")))}
          </strong>
          {localizedFields.length > 0 && (
            <span className="language-picker-footer">
              <LanguagePicker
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
            </span>
          )}
          {published && <span className="document-published">{t("objects.published_suffix")}</span>}
          {isDirty && <span>{t("objects.unsaved_suffix")}</span>}
        </>}
      >
          <StudioButton icon="save" variant={isCreate ? "primary" : undefined} disabled={busy} onClick={() => void save()}>
            {isCreate ? t("common.create") : t("documents.save_draft")}
          </StudioButton>
          {!isCreate && (
            <SplitButton icon="publish" variant="primary" disabled={busy} onClick={() => void publish("publish")}
              menuLabel={t("documents.more_publish_actions")}
              items={published ? [{ label: t("tree.unpublish"), icon: "unpublished", onClick: () => void publish("unpublish") }] : []}>
              {t("documents.save_and_publish")}
            </SplitButton>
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

// --- field rendering helpers ---



function ObjectLayout({
  nodes,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  nodes: ClassLayoutNode[];
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  return (
    <div className="object-layout">
      <ObjectLayoutNodes
        nodes={nodes}
        fields={fields}
        collections={collections}
          optionLists={optionLists}
                translations={translations}
        selectedLanguage={selectedLanguage}
        data={data}
        localizedData={localizedData}
        onChange={onChange}
      />
    </div>
  );
}

function ObjectLayoutNodes({
  nodes,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  nodes: ClassLayoutNode[];
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  return (
    <>
      {nodes.map((node, index) => (
        <ObjectLayoutNode
          key={`${node.type}-${node.field ?? index}-${index}`}
          node={node}
          fields={fields}
          collections={collections}
          optionLists={optionLists}
                    translations={translations}
          selectedLanguage={selectedLanguage}
          data={data}
          localizedData={localizedData}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function ObjectLayoutNode({
  node,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  node: ClassLayoutNode;
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  const t = useT();
  const adminMode = useAdminModeStore((state) => state.on);
  const [activeTab, setActiveTab] = useState(0);
  // Panel/group containers fold like the page settings sections:
  // open by default, the chevron in the legend toggles them.
  const [collapsed, setCollapsed] = useState(false);
  const inheritance = useContext(InheritanceContext);
  const children = node.children ?? [];
  const title = translateLayoutText(node.title_key, node.title, translations, true);
  const tooltip = translateLayoutText(node.tooltip_key, node.tooltip, translations);
  const renderChildren = (nodes: ClassLayoutNode[]) => (
    <ObjectLayoutNodes
      nodes={nodes}
      fields={fields}
      collections={collections}
          optionLists={optionLists}
      translations={translations}
      selectedLanguage={selectedLanguage}
      data={data}
      localizedData={localizedData}
      onChange={onChange}
    />
  );

  switch (node.type) {
    case "field": {
      const field = fields.find((candidate) => candidate.name === node.field);
      if (!field) {
        return <p role="alert">{t("objects.layout_unknown_field")} {node.field}</p>;
      }
      const own = inheritance?.hasOwn(field, selectedLanguage) ?? false;
      const wholeNull = inheritance?.wholeNull(field) ?? false;
      // The X sits in the field row; the disabled whole-null state keeps
      // its restore button in the hint line instead.
      const restore = inheritance && own && !wholeNull
        ? () => inheritance.reset(field, selectedLanguage)
        : undefined;
      return (
        <>
        <fieldset disabled={wholeNull || (isFieldLocked(field) && !adminMode)} className="object-field-scope" title={isFieldLocked(field) && !adminMode ? t("objects.field_locked") : undefined}>
        <FieldInput
          field={field}
          labelText={translateLayoutText(field.title_key, field.title || field.name, translations)}
          tooltipText={translateLayoutText(field.tooltip_key, field.tooltip, translations)}
          language={selectedLanguage}
          collections={collections}
          optionLists={optionLists}
                            inherited={!!inheritance && !own}
          onRestoreInheritance={restore}
          value={field.localized ? localizedData[field.name]?.[selectedLanguage] ?? "" : data[field.name] ?? ""}
          onChange={onChange}
        />
        </fieldset>
        {inheritance && own && wholeNull && (
          <div className="hint">
            <button type="button" onClick={() => inheritance.reset(field, selectedLanguage)}>{t("objects.reset_inheritance")}</button>
          </div>
        )}
        </>
      );
    }
    case "tabs": {
      const activeIndex = Math.min(activeTab, Math.max(children.length - 1, 0));
      const selected = children[activeIndex];
      return (
        <div className="object-layout-tabs">
          <SectionSubnav
            items={children.map((tab, index) => ({
              key: `${tab.title_key ?? tab.title ?? "tab"}-${index}`,
              label: translateLayoutText(tab.title_key, tab.title, translations, true),
              icon: "category",
            }))}
            activeKey={`${children[activeIndex]?.title_key ?? children[activeIndex]?.title ?? "tab"}-${activeIndex}`}
            onSelect={(key) => {
              const nextIndex = children.findIndex(
                (tab, index) => `${tab.title_key ?? tab.title ?? "tab"}-${index}` === key,
              );
              if (nextIndex >= 0) {
                setActiveTab(nextIndex);
              }
            }}
            ariaLabel={t("objects.categories")}
            showLabels="all"
          />
          {selected && (
            <div className="object-layout-tab-panel" role="tabpanel">
              {renderChildren(selected.children ?? [])}
            </div>
          )}
        </div>
      );
    }
    case "tab":
      return renderChildren(children);
    case "panel":
      return (
        <fieldset className="object-layout-panel">
          <legend>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title}</span>
            </button>
          </legend>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </fieldset>
      );
    case "group":
      return (
        <section className="object-layout-group">
          <h3>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title}</span>
            </button>
          </h3>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </section>
      );
    case "localizedfields":
      return (
        <fieldset className="object-layout-panel object-layout-localized-fields">
          <legend>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title || t("objects.localized_fields")}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title || t("objects.localized_fields")}</span>
            </button>
          </legend>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </fieldset>
      );
    case "heading":
      return <h3 className="object-layout-heading">{title}</h3>;
    case "note":
      return <p className="object-layout-note">{title}</p>;
    case "separator":
      return <hr className="object-layout-separator" />;
  }
}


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
function FieldInput({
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
