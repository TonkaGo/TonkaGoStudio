import { isElementDrag, showDrop } from "../../ui/dragDrop";
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { getAsset, listAssetChildren } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { getObject, listClasses } from "../../../api/endpoints";
import { DRAG_TYPES, ElementSelector, draggedElementKind, type ElementSelectorKind } from "../../ui/ElementSelector";
import { TokenListField } from "../../ui/TokenListField";
import { moveToken } from "../../ui/tokenList";
import { Modal } from "../../ui/Modal";
import { pushErrorToast } from "../../ui/toastStore";
import { ObjectSelect } from "../../ui/ObjectSelect";
import { StudioSelect } from "../../ui/StudioSelect";
import type { BrickField } from "./IframeLayoutEditor";

interface ElementValue {
  type: ElementSelectorKind;
  id: number;
}

function isElementValue(value: unknown): value is ElementValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const ref = value as Record<string, unknown>;
  return (ref.type === "asset" || ref.type === "document" || ref.type === "object") &&
    typeof ref.id === "number" && Number.isSafeInteger(ref.id) && ref.id > 0;
}

interface Props {
  label: string;
  settings: BrickField[];
  data: Record<string, unknown>;
  thumbnailNames: string[] | null;
  thumbnailError: string | null;
  onApply: (values: Record<string, unknown>) => void;
  onClose: () => void;
}

export function BrickSettingsModal({ label, settings, data, thumbnailNames, thumbnailError, onApply, onClose }: Props) {
  const t = useT();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(settings.filter((field) => field.type !== "element" && field.type !== "assetlist").map((field) => {
      const value = data[field.name];
      return [field.name, typeof value === "string" ? value : ""];
    })),
  );
  const [elements, setElements] = useState<Record<string, ElementValue | null>>(() =>
    Object.fromEntries(settings.filter((field) => field.type === "element").map((field) => {
      const value = data[field.name];
      return [field.name, isElementValue(value) ? value : null];
    })),
  );
  const [assetLists, setAssetLists] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(settings.filter((field) => field.type === "assetlist").map((field) => {
      const value = data[field.name];
      const ids = Array.isArray(value) ? value : [];
      return [field.name, ids.map((entry) => (typeof entry === "number" ? entry : Number(entry))).filter((id) => Number.isSafeInteger(id) && id > 0)];
    })),
  );
  const [assetPaths, setAssetPaths] = useState<Record<string, string>>({});

  // Resolve labels for pre-seeded assetlist entries (chips picked in
  // an earlier session have no path yet).
  useEffect(() => {
    for (const field of settings.filter((entry) => entry.type === "assetlist")) {
      for (const id of assetLists[field.name] ?? []) {
        const key = `${field.name}:${id}`;
        if (assetPaths[key]) continue;
        void getAsset(id)
          .then((asset) =>
            setAssetPaths((current) => (current[key] ? current : { ...current, [key]: asset.path })),
          )
          .catch(() => undefined);
      }
    }
    // assetLists identity changes are the trigger; paths only grow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetLists]);
  const [paths, setPaths] = useState<Record<string, string>>({});

  // An element chosen in an earlier session shows its path as well.
  useEffect(() => {
    for (const [name, value] of Object.entries(elements)) {
      if (!value || paths[name]) continue;
      const path = value.type === "asset" ? getAsset(value.id).then((asset) => asset.path)
        : value.type === "document" ? getDocument(value.id).then((document) => document.path)
        : getObject(value.id).then((detail) => detail.object.path);
      void path.then((found) => setPaths((current) => (current[name] ? current : { ...current, [name]: found }))).catch(() => undefined);
    }
    // Runs for the saved values only, choosing an element sets its path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [invalidFields, setInvalidFields] = useState<string[]>(() =>
    settings.filter((field) => data[field.name] != null &&
      (field.type === "element" ? !isElementValue(data[field.name])
        : field.type === "assetlist" ? !Array.isArray(data[field.name])
        : typeof data[field.name] !== "string")).map((field) => field.name),
  );
  const [selecting, setSelecting] = useState<string | null>(null);

  const [checking, setChecking] = useState(false);

  const setValue = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setInvalidFields((current) => current.filter((field) => field !== name));
  };

  const chooseFolder = async (name: string, id: number) => {
    setChecking(true);
    try {
      const asset = await getAsset(id);
      if (asset.type !== "folder") throw new Error(t("bricks.pick_asset_folder"));
      await listAssetChildren(id);
      setValue(name, String(id));
      setPaths((current) => ({ ...current, [name]: asset.path }));
    } catch (reason) {
      pushErrorToast(reason instanceof Error ? reason.message : t("bricks.asset_folder_pick_failed"));
    } finally {
      setChecking(false);
    }
  };

  const chooseAssetForList = async (field: BrickField, id: number, path: string) => {
    setChecking(true);
    try {
      const asset = await getAsset(id);
      if (asset.type === "folder") throw new Error(t("bricks.pick_asset_folder"));
      if (field.allowed_asset_types?.length && !field.allowed_asset_types.includes(asset.type)) throw new Error(t("selector.asset_type_not_allowed"));
      const currentList = assetLists[field.name] ?? [];
      if (field.max_items && field.max_items > 0 && currentList.length >= field.max_items && !currentList.includes(id)) {
        throw new Error(t("selector.max_items_reached", { max: field.max_items }));
      }
      setAssetLists((current) => {
        const list = current[field.name] ?? [];
        return { ...current, [field.name]: list.includes(id) ? list : [...list, id] };
      });
      setAssetPaths((current) => ({ ...current, [`${field.name}:${id}`]: path || asset.path }));
      setInvalidFields((current) => current.filter((name) => name !== field.name));
    } catch (reason) {
      pushErrorToast(reason instanceof Error ? reason.message : t("selector.pick_failed"));
    } finally {
      setChecking(false);
    }
  };

  const chooseElement = async (field: BrickField, kind: ElementSelectorKind, id: number, path: string) => {
    setChecking(true);
    try {
      if (field.allowed?.length && !field.allowed.includes(kind)) throw new Error(t("selector.kind_not_allowed"));
      let resolvedPath = path;
      if (kind === "asset") {
        const asset = await getAsset(id);
        if (field.allowed_asset_types?.length && !field.allowed_asset_types.includes(asset.type)) throw new Error(t("selector.asset_type_not_allowed"));
        resolvedPath ||= asset.path;
      } else if (kind === "document") {
        const document = await getDocument(id);
        if (field.allowed_document_types?.length && !field.allowed_document_types.includes(document.type)) throw new Error(t("selector.document_type_not_allowed"));
        resolvedPath ||= document.path;
      } else {
        const detail = await getObject(id);
        resolvedPath ||= detail.object.path;
        if (field.allowed_object_types?.length && !field.allowed_object_types.includes(detail.object.type)) throw new Error(t("bricks.object_type_not_allowed"));
        if (detail.object.type === "object" && field.allowed_classes?.length) {
          const classes = await listClasses();
          const objectClass = classes.find((item) => item.id === detail.object.class_id);
          if (!objectClass || !field.allowed_classes.some((allowed) => allowed === objectClass.name || allowed === objectClass.key)) {
            throw new Error(t("selector.class_not_allowed"));
          }
        }
      }
      setElements((current) => ({ ...current, [field.name]: { type: kind, id } }));
      setPaths((current) => ({ ...current, [field.name]: resolvedPath }));
      setInvalidFields((current) => current.filter((name) => name !== field.name));
    } catch (reason) {
      pushErrorToast(reason instanceof Error ? reason.message : t("selector.pick_failed"));
    } finally {
      setChecking(false);
    }
  };

  // Drag & drop from the studio trees: the dialog keeps the sidebar
  // free, every reference field is a drop zone for the kinds it takes.
  const dropKinds = (field: BrickField): ElementSelectorKind[] =>
    field.type === "element" ? (field.allowed?.length ? field.allowed : ["asset", "document", "object"]) : ["asset"];
  const onFieldDrop = (event: DragEvent<HTMLDivElement>, field: BrickField) => {
    const kind = draggedElementKind(event.dataTransfer.types, dropKinds(field));
    if (!kind || checking) return;
    event.preventDefault();
    event.stopPropagation();
    const id = Number(event.dataTransfer.getData(DRAG_TYPES[kind]));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    if (field.type === "element") void chooseElement(field, kind, id, "");
    else if (field.type === "assetlist") void chooseAssetForList(field, id, "");
    else void chooseFolder(field.name, id);
  };
  const dropZone = (field: BrickField, child: ReactNode) => (
    <div className="brick-setting-drop"
      onDragOver={(event) => {
        if (!isElementDrag(event.dataTransfer.types)) return;
        const allowed = !checking && draggedElementKind(event.dataTransfer.types, dropKinds(field));
        showDrop(event, allowed ? "into" : "invalid");
      }}
      onDrop={(event) => onFieldDrop(event, field)}>
      {child}
    </div>
  );
  const elementField = (field: BrickField) => {
    const picker = dropZone(field, (
      <TokenListField
        disabled={checking}
        maxItems={1}
        items={elements[field.name] ? [{
          key: `${elements[field.name]!.type}:${elements[field.name]!.id}`,
          label: paths[field.name] || `${elements[field.name]!.type} #${elements[field.name]!.id}`,
          icon: elements[field.name]!.type === "document" ? "description" : elements[field.name]!.type === "asset" ? "image" : "category",
        }] : []}
        onRemove={() => {
          setElements((current) => ({ ...current, [field.name]: null }));
          setInvalidFields((current) => current.filter((name) => name !== field.name));
        }}
        onReorder={() => undefined}
        onAdd={() => setSelecting(field.name)}
        addLabel={t("selector.pick_element")}
      />
    ));
    if (field.display !== "select" || !field.allowed_classes?.length) return picker;
    return (
      <ObjectSelect
        ariaLabel={field.label || field.name}
        classes={field.allowed_classes}
        disabled={checking}
        value={elements[field.name]?.id ?? null}
        fallback={picker}
        onChange={(id) => {
          if (id) void chooseElement(field, "object", id, "");
          else {
            setElements((current) => ({ ...current, [field.name]: null }));
            setInvalidFields((current) => current.filter((name) => name !== field.name));
          }
        }}
      />
    );
  };
  const hasDropFields = settings.some((field) => (field.type === "element" && field.display !== "select") || field.type === "assetlist" || field.type === "asset_folder");

  const selectingField = settings.find((field) => field.name === selecting);
  const invalidSelect = settings.some((field) =>
    (field.type === "select" && values[field.name] !== "" &&
      !field.options?.some((option) => option.value === values[field.name])) ||
    (field.type === "thumbnail" && thumbnailNames !== null && values[field.name] !== "" &&
      !thumbnailNames.includes(values[field.name])),
  );
  const thumbnailUnavailable = settings.some((field) => field.type === "thumbnail") && thumbnailNames === null;

  return (
    <>
      <Modal title={t("bricks.settings_title", { label })} onClose={onClose} className="brick-settings-modal" icon="tune" dismissOnBackdrop={false} keepSidebar blockDragEvents footer={
        <>
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <StudioButton variant="primary" disabled={checking || invalidSelect || invalidFields.length > 0 || thumbnailUnavailable}
            onClick={() => onApply({ ...values, ...elements, ...assetLists })}>{t("common.apply")}</StudioButton>
        </>
      }>
          {settings.map((field) => (
            <div key={field.name} className="brick-setting">
              <span>{field.label || field.name}</span>
              {field.type === "select" ? (
                <StudioSelect
                  ariaLabel={field.label || field.name}
                  value={values[field.name]}
                  options={[
                    { value: "", label: t("bricks.no_selection") },
                    ...(values[field.name] && !field.options?.some((option) => option.value === values[field.name])
                      ? [{ value: values[field.name], label: `${values[field.name]} ${t("bricks.unavailable")}`, disabled: true }]
                      : []),
                    ...(field.options ?? []).map((option) => ({ value: option.value, label: option.label })),
                  ]}
                  onChange={(value) => setValue(field.name, value)}
                />
              ) : field.type === "thumbnail" ? (
                <StudioSelect
                  ariaLabel={field.label || field.name}
                  value={values[field.name]}
                  disabled={thumbnailNames === null}
                  options={[
                    { value: "", label: thumbnailNames === null ? t("thumbnails.loading") : "Standard (thumb)" },
                    ...(thumbnailNames !== null && values[field.name] && !thumbnailNames.includes(values[field.name])
                      ? [{ value: values[field.name], label: `${values[field.name]} ${t("bricks.unavailable")}`, disabled: true }]
                      : []),
                    ...(thumbnailNames ?? []).map((name) => ({ value: name, label: name })),
                  ]}
                  onChange={(value) => setValue(field.name, value)}
                />
              ) : field.type === "element" ? elementField(field) : field.type === "asset_folder" ? dropZone(field, (
                <TokenListField
                  disabled={checking}
                  maxItems={1}
                  items={values[field.name] ? [{
                    key: values[field.name],
                    label: paths[field.name] || t("bricks.asset_folder_label", { name: values[field.name] }),
                    icon: "folder",
                  }] : []}
                  onRemove={() => setValue(field.name, "")}
                  onReorder={() => undefined}
                  onAdd={() => setSelecting(field.name)}
                  addLabel={t("bricks.choose_folder")}
                />
              )) : field.type === "assetlist" ? dropZone(field, (
                <TokenListField
                  disabled={checking}
                  maxItems={field.max_items && field.max_items > 0 ? field.max_items : undefined}
                  items={(assetLists[field.name] ?? []).map((id) => ({
                    key: String(id),
                    label: assetPaths[`${field.name}:${id}`] || `Asset #${id}`,
                    icon: "image",
                  }))}
                  onRemove={(index) =>
                    setAssetLists((current) => ({
                      ...current,
                      [field.name]: (current[field.name] ?? []).filter((_, position) => position !== index),
                    }))
                  }
                  onReorder={(from, to) =>
                    setAssetLists((current) => ({
                      ...current,
                      [field.name]: moveToken(current[field.name] ?? [], from, to),
                    }))
                  }
                  onAdd={() => setSelecting(field.name)}
                  addLabel={t("selector.pick_element")}
                />
              )) : <span role="alert">{t("bricks.unknown_setting_type")} {field.type}</span>}
            </div>
          ))}
          {invalidSelect && <p role="alert">{t("bricks.invalid_saved_selection")}</p>}
          {invalidFields.length > 0 && <p role="alert">{t("bricks.invalid_settings", { fields: invalidFields.join(", ") })}</p>}
          {thumbnailError && thumbnailUnavailable && <p role="alert">{t("thumbnails.load_failed")} {thumbnailError}</p>}
          {hasDropFields && <p className="hint">{t("bricks.drop_hint")}</p>}
          <p className="hint">{t("bricks.preview_after_save_hint")}</p>
      </Modal>
      <ElementSelector open={selecting !== null} kinds={selectingField?.type === "element" ? selectingField.allowed : ["asset"]}
        filters={selectingField?.type === "element" ? { types: {
          asset: selectingField.allowed_asset_types?.length ? selectingField.allowed_asset_types : undefined,
          document: selectingField.allowed_document_types?.length ? selectingField.allowed_document_types : undefined,
          object: selectingField.allowed_object_types?.length ? selectingField.allowed_object_types : undefined,
        }, classes: selectingField.allowed_classes } : selectingField?.type === "assetlist" ? { types: { asset: selectingField.allowed_asset_types?.length ? selectingField.allowed_asset_types : undefined } } : { types: { asset: ["folder"] } }}
        title={(selectingField?.type === "element" || selectingField?.type === "assetlist") ? t("selector.pick_element") : t("bricks.choose_asset_folder")}
        onClose={() => setSelecting(null)}
        onPick={(kind, id, path) => {
          if (selectingField?.type === "element") void chooseElement(selectingField, kind, id, path);
          else if (selectingField?.type === "assetlist") void chooseAssetForList(selectingField, id, path);
          else if (selecting) void chooseFolder(selecting, id);
        }} />
    </>
  );
}