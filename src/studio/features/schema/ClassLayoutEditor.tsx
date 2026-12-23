import { showDrop } from "../../ui/dragDrop";
import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { t, useT } from "../../i18n";
import { useMemo, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import type { FieldType } from "../../../api/endpoints";
import type { Class, ClassLayoutNode } from "../../../api/types";
import { Icon } from "../../ui/Icon";
import { TreeContextMenu, type MenuItem } from "../../tree/SidebarSection";
import {
  applyLayoutDrop,
  collectLayoutFields,
  type LayoutDragItem,
  type LayoutDropTarget,
} from "./classLayoutTree";
import { IconPicker } from "../../ui/IconPicker";
import { FieldRulesInputs } from "./FieldRulesInputs";
import type { EditableRules } from "./fieldRules";

export interface EditableField extends EditableRules {
  name: string;
  type: string;
  required: boolean;
  localized: boolean;
  locked: boolean;
  options: string;
  options_provider: string;
  allowed_classes: string;
  allowed: string;
  allowed_asset_types: string;
  allowed_document_types: string;
  title: string;
  title_key: string;
  tooltip: string;
  tooltip_key: string;
  width: string;
  max_items: number;
}

interface Props {
  className: string;
  classKey: string;
  groupName: string;
  icon?: string;
  fields: EditableField[];
  fieldTypes: FieldType[];
  classes: Class[] | null;
  collectionKeys: string[];
  optionLists?: { key: string; title: string }[];
  layout: ClassLayoutNode[];
  onClassChange: (patch: { name?: string; groupName?: string; icon?: string; key?: string }) => void;
  kind?: "class" | "collection";
  keyEditable?: boolean;
  hideGroup?: boolean;
  allowLocalized?: boolean;
  allowInheritance?: boolean;
  inheritanceLocked?: boolean;
  onAllowInheritanceChange?: (value: boolean) => void;
  onChange: (layout: ClassLayoutNode[]) => void;
  onAddField: (type: string) => string;
  onPatchField: (index: number, patch: Partial<EditableField>) => void;
  onRemoveField: (name: string) => void;
}

type Selection =
  | { kind: "class" }
  | { kind: "layout"; path: number[] }
  | { kind: "unplaced"; name: string };

type TreeTarget =
  | { kind: "class" }
  | { kind: "layout"; path: number[] }
  | { kind: "unplaced"; name: string };

type PaletteType = Exclude<ClassLayoutNode["type"], "field" | "tab">;

const dragType = "application/x-tonkago-layout";
const layoutTools = (t: (text: string) => string): { type: PaletteType; label: string }[] => [
  { type: "localizedfields", label: t("schema.localizedfields") },
  { type: "group", label: t("schema.group") },
  { type: "panel", label: t("schema.panel") },
  { type: "tabs", label: t("schema.tabgroup") },
  { type: "heading", label: t("schema.heading") },
  { type: "note", label: t("schema.note") },
  { type: "separator", label: t("schema.divider") },
];

export function ClassLayoutEditor({
  className,
  classKey,
  groupName,
    icon,
  fields,
  fieldTypes,
  classes,
  collectionKeys,
  optionLists = [],
  layout,
  onClassChange,
  kind = "class",
  keyEditable = false,
  hideGroup = false,
  allowLocalized = true,
  allowInheritance,
  inheritanceLocked = false,
  onAllowInheritanceChange,
  onChange,
  onAddField,
  onPatchField,
  onRemoveField,
}: Props) {
  const t = useT();
  const translatedKindLabel = kind === "class" ? t("schema.kind_class") : t("schema.kind_collection");
  const [selected, setSelected] = useState<Selection>({ kind: "class" });
  const [menu, setMenu] = useState<{ x: number; y: number; target: TreeTarget } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const placedFields = useMemo(() => new Set(collectLayoutFields(layout)), [layout]);
  const unplacedFields = fields.filter((field) => !placedFields.has(field.name));
  const selectedNode = selected.kind === "layout" ? nodeAtPath(layout, selected.path) : null;
  const selectedFieldName =
    selected.kind === "unplaced"
      ? selected.name
      : selectedNode?.type === "field"
        ? selectedNode.field
        : undefined;
  const selectedField = fields.find((field) => field.name === selectedFieldName);

  const beginDrag = (event: DragEvent, item: LayoutDragItem) => {
    event.dataTransfer.setData(dragType, JSON.stringify(item));
    event.dataTransfer.setData("text/plain", "TonkaGo-Klassenlayout");
    event.dataTransfer.effectAllowed = item.kind === "move" ? "move" : "copy";
  };

  const dropAt = (event: DragEvent, target: LayoutDropTarget) => {
    event.preventDefault();
    event.stopPropagation();
    const item = readDragItem(event.dataTransfer.getData(dragType));
    if (!item) {
      return;
    }
    const movedNode = item.kind === "move" ? nodeAtPath(layout, item.path) : null;
    const next = applyLayoutDrop(layout, item, target);
    if (!next) {
      return;
    }
    onChange(next);
    if (movedNode) {
      const path = findNodePath(next, (node) => node === movedNode);
      if (path) {
        setSelected({ kind: "layout", path });
      }
    } else if (item.kind === "field") {
      const path = findNodePath(next, (node) => node.type === "field" && node.field === item.field);
      if (path) {
        setSelected({ kind: "layout", path });
      }
    }
    setCollapsed((current) => expandPath(current, target.parentPath));
  };

  const targetFor = (target: TreeTarget): LayoutDropTarget => {
    if (target.kind === "class" || target.kind === "unplaced") {
      return { parentPath: [], index: layout.length };
    }
    const node = nodeAtPath(layout, target.path);
    if (node && canContain(node.type)) {
      return { parentPath: target.path, index: node.children?.length ?? 0 };
    }
    return {
      parentPath: target.path.slice(0, -1),
      index: target.path[target.path.length - 1] + 1,
    };
  };

  const addField = (type: string, target: TreeTarget) => {
    const position = targetFor(target);
    const name = onAddField(type);
    const next = applyLayoutDrop(layout, { kind: "field", field: name }, position);
    if (!next) {
      onRemoveField(name);
      return;
    }
    onChange(next);
    const path = findNodePath(next, (node) => node.type === "field" && node.field === name);
    if (path) {
      setSelected({ kind: "layout", path });
    }
    setCollapsed((current) => expandPath(current, position.parentPath));
  };

  const addLayoutNode = (type: PaletteType | "tab", target: TreeTarget) => {
    const position = targetFor(target);
    const node = makeLayoutNode(type, type === "tab" ? position.index + 1 : 1);
    const next = applyLayoutDrop(layout, { kind: "palette", node }, position);
    if (!next) {
      return;
    }
    onChange(next);
    setSelected({ kind: "layout", path: [...position.parentPath, position.index] });
    setCollapsed((current) => expandPath(current, position.parentPath));
  };

  const removeNode = (path: number[]) => {
    const node = nodeAtPath(layout, path);
    const next = removeNodeAtPath(layout, path);
    onChange(next);
    if (node?.type === "field" && node.field) {
      setSelected({ kind: "unplaced", name: node.field });
    } else {
      setSelected({ kind: "class" });
    }
  };

  const removeFieldByName = (name: string) => {
    onRemoveField(name);
    setSelected({ kind: "class" });
  };

  const placeUnplacedField = (name: string) => {
    const next = applyLayoutDrop(layout, { kind: "field", field: name }, { parentPath: [], index: layout.length });
    if (!next) {
      return;
    }
    onChange(next);
    const path = findNodePath(next, (node) => node.type === "field" && node.field === name);
    if (path) {
      setSelected({ kind: "layout", path });
    }
  };

  const patchFieldByName = (name: string, patch: Partial<EditableField>) => {
    const index = fields.findIndex((field) => field.name === name);
    if (index >= 0) {
      onPatchField(index, patch);
      if (patch.name && selected.kind === "unplaced" && selected.name === name) {
        setSelected({ kind: "unplaced", name: patch.name });
      }
    }
  };

  const showMenu = (event: ReactMouseEvent, target: TreeTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, target });
  };

  const openTarget = (target: TreeTarget) => {
    if (target.kind === "class") {
      setSelected({ kind: "class" });
    } else if (target.kind === "unplaced") {
      setSelected({ kind: "unplaced", name: target.name });
    } else {
      setSelected({ kind: "layout", path: target.path });
    }
  };

  const makeMenuItems = (target: TreeTarget): MenuItem[] => {
    const items: MenuItem[] = target.kind === "class"
      ? []
      : [{ label: t("schema.open_settings"), action: () => openTarget(target) }];
    const targetNode = target.kind === "layout" ? nodeAtPath(layout, target.path) : null;
    const isTabsContainer = targetNode?.type === "tabs";
    const isFieldTarget = target.kind === "unplaced" || targetNode?.type === "field";
    const isLeafLayout = targetNode?.type === "heading" || targetNode?.type === "note" || targetNode?.type === "separator";
    const isStructural = target.kind === "class" || (target.kind === "layout" && !isFieldTarget && !isLeafLayout);
    const convertName =
      target.kind === "unplaced" ? target.name : targetNode?.type === "field" ? targetNode.field : undefined;
    const convertField = fields.find((field) => field.name === convertName);
    if (convertField) {
      items.push({
        label: t("schema.convert_type"),
        children: groupFieldTypes(fieldTypes).map((group) => ({
          label: group.label,
          children: group.types
            .filter((type) => type.name !== convertField.type)
            .map((type) => ({
              label: fieldTypeLabel(type.name),
              action: () => onPatchField(fields.indexOf(convertField), typeChangePatch(convertField, type.name, fieldTypes)),
            })),
        })),
      });
    }
    if (!isTabsContainer && isStructural) {
      items.push({
        label: t("schema.add_field"),
        children: groupFieldTypes(fieldTypes).map((group) => ({
          label: group.label,
          children: group.types.map((type) => ({
            label: fieldTypeLabel(type.name),
            action: () => addField(type.name, target),
          })),
        })),
      });
    } else if (isTabsContainer) {
    }
    const layoutItems = layoutTools(t)
      .filter((tool) => (tool.type !== "tabs" || !isTabsContainer) && (allowLocalized || tool.type !== "localizedfields"))
      .map((tool) => ({
        label: tool.label,
        action: () => addLayoutNode(tool.type, target),
      }));
    if (!isTabsContainer && isStructural) {
      items.push({ label: t("schema.add_layout_element"), children: layoutItems });
    }

    if (target.kind === "layout" && targetNode) {
      if (targetNode.type === "field" && targetNode.field) {
        items.push(
          { label: t("schema.detach_layout"), action: () => removeNode(target.path) },
          { label: t("schema.delete_field"), danger: true, action: () => removeFieldByName(targetNode.field!) },
        );
      } else {
        items.push({
          label: t("schema.remove_layout_element"),
          danger: true,
          action: () => removeNode(target.path),
        });
      }
    } else if (target.kind === "unplaced") {
      items.push({
        label: t("schema.insert_layout"),
        action: () => placeUnplacedField(target.name),
      });
      items.push({
        label: t("schema.delete_field"),
        danger: true,
        action: () => removeFieldByName(target.name),
      });
    }
    return items;
  };

  const renderDropMarker = (parentPath: number[], index: number, key: string) => (
    <li
      key={key}
      className="class-layout-tree-drop"
      aria-label={t("schema.drop_here")}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(dragType)) return;
        showDrop(event, "before", event.dataTransfer.effectAllowed === "move" ? "move" : "copy");
      }}
      onDrop={(event) => dropAt(event, { parentPath, index })}
    />
  );

  const renderNodes = (nodes: ClassLayoutNode[], parentPath: number[] = []): ReactNode[] =>
    nodes.flatMap((node, index) => {
      const path = [...parentPath, index];
      const pathKey = path.join(".");
      const selectedHere = selected.kind === "layout" && samePath(selected.path, path);
      const expanded = !collapsed.has(pathKey);
      const field = node.type === "field" ? fields.find((candidate) => candidate.name === node.field) : undefined;
      const title = field ? field.title.trim() || field.name : node.title?.trim() || layoutTitle(node.type);
      const childNodes = node.children ?? [];
      const expandable = canContain(node.type);
      const dropTargetForNode = expandable
        ? { parentPath: path, index: childNodes.length }
        : { parentPath, index: index + 1 };
      return [
        renderDropMarker(parentPath, index, `before:${pathKey}`),
        <li key={`node:${pathKey}`} className="class-layout-tree-node">
          <div
            className={`tree-row class-layout-tree-row${selectedHere ? " is-selected" : ""}`}
            onDragOver={expandable ? (event) => {
              if (!event.dataTransfer.types.includes(dragType)) return;
              showDrop(event, "into", event.dataTransfer.effectAllowed === "move" ? "move" : "copy");
            } : undefined}
            onDrop={expandable ? (event) => dropAt(event, dropTargetForNode) : undefined}
          >
            {expandable ? (
              <button
                type="button"
                className="tree-toggle"
                aria-expanded={expanded}
                aria-label={expanded ? t("schema.collapse") : t("schema.expand")}
                onClick={() => setCollapsed((current) => togglePath(current, pathKey))}
              >
                <Icon name={expanded ? "expand_more" : "chevron_right"} aria-hidden />
              </button>
            ) : <span className="tree-toggle class-layout-tree-toggle-empty" />}
            <button
              type="button"
              className="tree-label class-layout-tree-label"
              draggable
              title={title}
              onClick={() => setSelected({ kind: "layout", path })}
              onContextMenu={(event) => showMenu(event, { kind: "layout", path })}
              onDragStart={(event) => beginDrag(event, { kind: "move", path })}
            >
              <Icon name={field ? "data_object" : layoutIcon(node.type)} />
              <span>{title}</span>
              {field && <small>{field.type}</small>}
            </button>
          </div>
          {expandable && expanded && (
            <ul>
              {renderNodes(childNodes, path)}
              {renderDropMarker(path, childNodes.length, `end:${pathKey}`)}
            </ul>
          )}
        </li>,
      ];
    }).concat(
      parentPath.length === 0
        ? [renderDropMarker([], nodes.length, "end:root")]
        : [],
    );

  const renderFieldRow = (field: EditableField) => (
    <li key={field.name}>
      <div className={`tree-row class-layout-tree-row${selected.kind === "unplaced" && selected.name === field.name ? " is-selected" : ""}`}>
        <span className="tree-toggle class-layout-tree-toggle-empty" />
        <button
          type="button"
          className="tree-label class-layout-tree-label"
          draggable
          title={field.name}
          onClick={() => setSelected({ kind: "unplaced", name: field.name })}
          onContextMenu={(event) => showMenu(event, { kind: "unplaced", name: field.name })}
          onDragStart={(event) => beginDrag(event, { kind: "field", field: field.name })}
        >
          <Icon name="description" />
          <span>{field.title.trim() || field.name}</span>
          <small>{field.type}</small>
        </button>
      </div>
    </li>
  );

  return (
    <section className="class-layout-editor" aria-label={t("schema.structure")}>
      <div className="class-designer">
        <aside className="class-designer-sidebar" aria-label={t("schema.navigation_aria")}>
          <div className="class-layout-tree-heading">
            <h3>{t("schema.structure")}</h3>
            <span>{fields.length} {t("schema.fields_count")}</span>
          </div>
          <p className="class-layout-tree-hint">{t("schema.tree_hint")}</p>
          <ul className="class-layout-tree">
            <li>
              <div className={`tree-row class-layout-tree-row class-layout-tree-root${selected.kind === "class" ? " is-selected" : ""}`}>
                <span className="tree-toggle class-layout-tree-toggle-empty" />
                <button
                  type="button"
                  className="tree-label class-layout-tree-label"
                  onClick={() => setSelected({ kind: "class" })}
                  onContextMenu={(event) => showMenu(event, { kind: "class" })}
                >
                  <Icon name="category" />
                  <span>{className || t("schema.new_kind", { kindLabel: translatedKindLabel })}</span>
                </button>
              </div>
              <ul>
                {renderNodes(layout)}
                {unplacedFields.length > 0 && (
                  <li className="class-layout-unplaced-group">
                    <div className="tree-row class-layout-tree-row">
                      <span className="tree-toggle class-layout-tree-toggle-empty" />
                      <span className="tree-label class-layout-tree-label class-layout-tree-section-label">
                        <Icon name="folder" />
                        <span>{t("schema.not_placed")}</span>
                        <small>{unplacedFields.length}</small>
                      </span>
                    </div>
                    <ul>{unplacedFields.map(renderFieldRow)}</ul>
                  </li>
                )}
              </ul>
            </li>
          </ul>
        </aside>

        <main className="class-layout-inspector">
          {selected.kind === "class" && (
            <section className="class-layout-inspector-panel">
              <header>
                <Icon name={icon || "category"} />
                <div>
                  <h3>{t("schema.basic_settings")}</h3>
                  <p>{hideGroup ? t("schema.identity_hint", { kindLabel: translatedKindLabel }) : t("schema.identity_grouping_hint", { kindLabel: translatedKindLabel })}</p>
                </div>
              </header>
              <label>
                {kind === "class" ? t("schema.class_name") : t("schema.title_label")}
                <StudioInput value={className} onChange={(event) => onClassChange({ name: event.target.value })} />
              </label>
              {!hideGroup && (
                <>
                  <label>
                    {t("schema.group")}
                    <StudioInput
                      value={groupName}
                      placeholder={t("schema.optional_placeholder")}
                      onChange={(event) => onClassChange({ groupName: event.target.value })}
                    />
                  </label>
                  <label>
                    {t("classes.icon")}
                    <IconPicker value={icon} onChange={(next) => onClassChange({ icon: next })} />
                  </label>
                </>
              )}
              {(classKey || keyEditable) && (
                <label>
                  {t("schema.key_label", { kindLabel: translatedKindLabel })}
                  <StudioInput
                    value={classKey}
                    readOnly={!keyEditable}
                    onChange={(event) => onClassChange({ key: event.target.value })}
                  />
                </label>
              )}
              {onAllowInheritanceChange && (
                <>
                  <label>
                    <StudioCheckbox
                      checked={allowInheritance ?? false}
                      disabled={inheritanceLocked}
                      onChange={(event) => onAllowInheritanceChange(event.target.checked)}
                    />
                    {t("schema.allow_inheritance")}
                  </label>
                  <p className="hint">{t("schema.inheritance_preview_hint")}</p>
                </>
              )}
            </section>
          )}
          {selectedField && (
            <FieldInspector
              field={selectedField}
              fieldTypes={fieldTypes}
              classes={classes}
              collectionKeys={collectionKeys}
          optionLists={optionLists}
              countable={allowLocalized}
              onPatch={(patch) => patchFieldByName(selectedField.name, patch)}
              onRemove={() => removeFieldByName(selectedField.name)}
              onPlace={selected.kind === "unplaced" ? () => placeUnplacedField(selectedField.name) : undefined}
            />
          )}
          {selected.kind === "layout" && selectedNode && selectedNode.type !== "field" && (
            <LayoutInspector
              node={selectedNode}
              onPatch={(patch) => onChange(updateNodeAtPath(layout, selected.path, (current) => ({ ...current, ...patch })))}
              onRemove={() => removeNode(selected.path)}
            />
          )}
          {selected.kind === "layout" && !selectedNode && (
            <p className="hint">{t("schema.element_gone")}</p>
          )}
        </main>
      </div>
      {menu && (
        <TreeContextMenu
          x={menu.x}
          y={menu.y}
          items={makeMenuItems(menu.target)}
          onClose={() => setMenu(null)}
        />
      )}
    </section>
  );
}

function typeChangePatch(field: EditableField, type: string, fieldTypes: FieldType[]): Partial<EditableField> {
  const modeOf = (name: string) => {
    if (name === "fieldcollection") return "collections";
    return fieldTypes.find((candidate) => candidate.name === name)?.requires_options ? "options" : null;
  };
  const patch: Partial<EditableField> = { type };
  if (modeOf(field.type) !== modeOf(type)) {
    patch.options = "";
    patch.options_provider = "";
  }
  if (type !== "select" && type !== "multiselect") {
    patch.options_provider = "";
  }
  if (type !== "relation" && type !== "relations") {
    patch.allowed_classes = "";
    patch.allowed_asset_types = "";
    patch.allowed_document_types = "";
  }
  const isRelationType = (name: string) => name === "relation" || name === "relations";
  const restrictionKind = (name: string) => isRelationType(name) ? "relation" : name === "asset" || name === "assets" ? "asset" : "other";
  if (restrictionKind(field.type) !== restrictionKind(type)) {
    patch.allowed = "";
  }
  return patch;
}

export function FieldInspector({
  field,
  fieldTypes,
  classes,
  collectionKeys,
  optionLists = [],
  countable = true,
  onPatch,
  onRemove,
  onPlace,
}: {
  field: EditableField;
  fieldTypes: FieldType[];
  classes: Class[] | null;
  collectionKeys: string[];
  optionLists?: { key: string; title: string }[];
  /** Only class fields count for completeness, not those of a collection. */
  countable?: boolean;
  onPatch: (patch: Partial<EditableField>) => void;
  onRemove: () => void;
  onPlace?: () => void;
}) {
  const t = useT();
  const isRelation = field.type === "relation" || field.type === "relations";
  const isAsset = field.type === "asset" || field.type === "assets";
  const optionsRequired = fieldTypes.find((type) => type.name === field.type)?.requires_options ?? false;
  const optionsLabel = field.type === "fieldcollection" ? t("collections.options_label") : t("schema.select_options");

  return (
    <section className="class-layout-inspector-panel class-layout-field-inspector">
      <header>
        <Icon name="description" />
        <div>
          <h3>{t("schema.field_settings")}</h3>
          <p>{field.name} · {field.type}</p>
        </div>
      </header>
      {onPlace && <button type="button" onClick={onPlace}>{t("schema.insert_layout")}</button>}
      <label>
        {t("schema.field_name")}
        <StudioInput value={field.name} onChange={(event) => onPatch({ name: event.target.value })} />
      </label>
      <label className="class-layout-check">
        <StudioCheckbox checked={field.required} onChange={(event) => onPatch({ required: event.target.checked })} />
        {t("schema.required")}
      </label>
      {field.type !== "newsletterconfirmed" && (
        <label className="class-layout-check" title={t("schema.locked_hint")}>
          <StudioCheckbox checked={field.locked} onChange={(event) => onPatch({ locked: event.target.checked })} />
          {t("schema.locked")}
        </label>
      )}
      <FieldRulesInputs type={field.type} required={field.required} rules={field} countable={countable} onPatch={onPatch} />
      {field.localized && <p className="hint">{t("schema.localized_hint")}</p>}
      {isRelation && (
        <RelationRestrictions field={field} classes={classes} onPatch={onPatch} />
      )}
      {isAsset && (
        <RestrictionSelector
          title={t("schema.allowed_asset_types")}
          options={[["image", t("assets.type_images")], ["document", t("schema.subtype_documents")], ["video", t("assets.type_videos")], ["audio", t("assets.type_audio")], ["other", t("schema.subtype_other_files")]]}
          value={field.allowed}
          onChange={(allowed) => onPatch({ allowed })}
        />
      )}
      {(field.type === "select" || field.type === "multiselect") && (
        <label>
          {t("schema.options_provider")}
          <StudioSelect
            value={field.options_provider}
            onChange={(selectedValue) => onPatch({ options_provider: selectedValue, options: "" })}
            options={[
              { value: "", label: `– ${t("schema.options_provider_static")} –` },
              ...optionLists.map(list => ({ value: list.key, label: `${list.title || list.key} (${list.key})` })),
            ]}
          />
          <span className="hint">{t("schema.options_provider_hint")}</span>
        </label>
      )}
      {field.type === "fieldcollection" ? (
        <fieldset className="class-layout-collection-picker">
          <legend>{optionsLabel}</legend>
          {collectionKeys.length === 0 ? (
            <p className="hint">{t("collections.no_collections")}</p>
          ) : (
            collectionKeys.map((key) => {
              const selected = field.options.split(",").map((entry) => entry.trim()).filter(Boolean);
              return (
                <label key={key} className="class-layout-check">
                  <StudioCheckbox
                    checked={selected.includes(key)}
                    onChange={(event) => {
                      const next = event.target.checked ? [...selected, key] : selected.filter((entry) => entry !== key);
                      onPatch({ options: next.join(", ") });
                    }}
                  />
                  {key}
                </label>
              );
            })
          )}
        </fieldset>
      ) : optionsRequired && !field.options_provider && (
        <label>
          {optionsLabel}
          <StudioInput
            value={field.options}
            placeholder={t("schema.options_placeholder")}
            onChange={(event) => onPatch({ options: event.target.value })}
          />
        </label>
      )}
      {(field.type === "relations" || field.type === "assets") && (
        <label>
          {t("schema.max_items")}
          <StudioInput
            type="number"
            min={0}
            value={field.max_items || ""}
            placeholder={t("schema.max_items_hint")}
            onChange={(event) => onPatch({ max_items: Number(event.target.value) || 0 })}
          />
          <span className="hint">{t("schema.max_items_hint")}</span>
        </label>
      )}
      <datalist id="class-layout-collection-keys">
        {collectionKeys.map((key) => <option key={key} value={key} />)}
      </datalist>
      <label>
        {t("schema.label_fallback")}
        <StudioInput value={field.title} onChange={(event) => onPatch({ title: event.target.value })} />
      </label>
      <label>
        {t("schema.label_key")}
        <StudioInput value={field.title_key} placeholder={t("schema.title_key_example")} onChange={(event) => onPatch({ title_key: event.target.value })} />
      </label>
      <label>
        {t("schema.hint_fallback")}
        <StudioInput value={field.tooltip} onChange={(event) => onPatch({ tooltip: event.target.value })} />
      </label>
      <label>
        {t("schema.hint_key")}
        <StudioInput value={field.tooltip_key} placeholder={t("schema.tooltip_key_example")} onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
      </label>
      <label>
        {t("schema.field_width")}
        <StudioSelect value={field.width} onChange={(selectedValue) => onPatch({ width: selectedValue })}
          options={[
            { value: "", label: t("schema.width_full") },
            { value: "half", label: t("schema.width_half") },
            { value: "third", label: t("schema.width_third") },
          ]}
        />
      </label>
      <StudioButton variant="danger" onClick={onRemove}>{t("schema.delete_field")}</StudioButton>
    </section>
  );
}

const relationKinds = [
  ["object", "properties.for_objects"],
  ["asset", "properties.for_assets"],
  ["document", "schema.kind_pages"],
] as const;
type RelationKind = typeof relationKinds[number][0];

export function updateAllowedKinds(value: string, kind: RelationKind, checked: boolean): string {
  const saved = value.split(",").map((part) => part.trim()).filter(Boolean);
  const selected = saved.length ? saved : relationKinds.map(([key]) => key);
  const next = selected.filter((item) => item !== kind);
  if (checked) next.push(kind);
  if (next.length === 0 || (next.length === relationKinds.length && relationKinds.every(([key]) => next.includes(key)))) {
    return "";
  }
  return next.join(", ");
}

function RelationRestrictions({ field, classes, onPatch }: {
  field: EditableField;
  classes: Class[] | null;
  onPatch: (patch: Partial<EditableField>) => void;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState<RelationKind | null>(null);
  const selected = field.allowed.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-relation-restrictions">
      <legend>{t("schema.allowed_kinds")}</legend>
      <p className="hint">{t("schema.kinds_hint")}</p>
      <p className="hint">{t("schema.existing_refs_hint")}</p>
      {relationKinds.map(([kind, labelKey]) => {
        const label = t(labelKey);
        const allowed = selected.length === 0 || selected.includes(kind);
        const open = expanded === kind;
        return (
          <div className="class-layout-relation-kind" key={kind}>
            <div className="class-layout-relation-kind-heading">
              <StudioCheckbox
                aria-label={t("schema.allow_kind", { label: label })}
                checked={allowed}
                onChange={(event) => {
                  onPatch({ allowed: updateAllowedKinds(field.allowed, kind, event.target.checked) });
                  if (event.target.checked) setExpanded(kind);
                }}
              />
              <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : kind)}>
                <span>{label}</span>
                <Icon name={open ? "expand_more" : "chevron_right"} aria-hidden />
              </button>
            </div>
            {open && (
              <div className="class-layout-relation-kind-content">
                {!allowed && <p className="hint">{t("schema.kind_not_allowed_kept")}</p>}
                {kind === "object" && (
                  <AllowedClassesSelector
                    classes={classes}
                    value={field.allowed_classes}
                    onChange={(allowed_classes) => onPatch({ allowed_classes })}
                  />
                )}
                {kind === "asset" && (
                  <RestrictionSelector
                    title={t("schema.allowed_asset_types")}
                    options={[["image", t("assets.type_images")], ["document", t("schema.subtype_documents")], ["video", t("assets.type_videos")], ["audio", t("assets.type_audio")], ["other", t("schema.subtype_other_files")]]}
                    value={field.allowed_asset_types}
                    onChange={(allowed_asset_types) => onPatch({ allowed_asset_types })}
                  />
                )}
                {kind === "document" && (
                  <RestrictionSelector
                    title={t("schema.allowed_page_types")}
                    options={[["document", t("schema.subtype_pages")], ["snippet", t("selector.type_snippet")], ["link", t("selector.type_link")], ["email", t("schema.subtype_emails")]]}
                    value={field.allowed_document_types}
                    onChange={(allowed_document_types) => onPatch({ allowed_document_types })}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

function RestrictionSelector({ title, options, value, onChange }: {
  title: string;
  options: [string, string][];
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>{title}</legend>
      <p className="hint">{t("schema.no_restriction_hint")}</p>
      {options.map(([key, label]) => (
        <label key={key} className="class-layout-check">
          <StudioCheckbox checked={selected.includes(key)} onChange={(event) => {
            onChange(updateAllowedClasses(value, [key], event.target.checked, key));
          }} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

export function AllowedClassesSelector({
  classes,
  value,
  onChange,
}: {
  classes: Class[] | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  const matches = (entry: Class, candidate: string) => candidate === entry.key || candidate === entry.name;
  const unknown = selected.filter((candidate) => !classes?.some((entry) => matches(entry, candidate)));

  const toggle = (values: string[], checked: boolean, replacement: string) => {
    onChange(updateAllowedClasses(value, values, checked, replacement));
  };

  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>{t("schema.allowed_classes")}</legend>
      <p className="hint">{t("schema.classes_no_restriction_hint")}</p>
      <p className="hint">{t("schema.existing_values_hint")}</p>
      {classes === null ? (
        <p className="hint">{t("schema.classes_loading")}</p>
      ) : (
        <>
          {classes.map((entry) => {
            const key = entry.key || entry.name;
            const aliases = [entry.name, key];
            return (
              <label className="class-layout-check" key={entry.id}>
                <StudioCheckbox
                  checked={selected.some((candidate) => matches(entry, candidate))}
                  onChange={(event) => toggle(aliases, event.target.checked, key)}
                />
                {entry.name}
              </label>
            );
          })}
          {unknown.map((candidate) => (
            <label className="class-layout-check" key={candidate}>
              <StudioCheckbox
                checked
                onChange={(event) => toggle([candidate], event.target.checked, candidate)}
              />
              {candidate} {t("schema.class_not_found")}
            </label>
          ))}
          {classes.length === 0 && <p className="hint">{t("schema.no_classes")}</p>}
        </>
      )}
    </fieldset>
  );
}

export function updateAllowedClasses(value: string, aliases: string[], checked: boolean, key: string): string {
  const remaining = value.split(",").map((part) => part.trim()).filter((candidate) => candidate && !aliases.includes(candidate));
  return (checked ? [...remaining, key] : remaining).join(", ");
}

function LayoutInspector({
  node,
  onPatch,
  onRemove,
}: {
  node: ClassLayoutNode;
  onPatch: (patch: Partial<ClassLayoutNode>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const hasSettings = node.type === "tab" || node.type === "panel" || node.type === "group" ||
    node.type === "localizedfields" || node.type === "heading" || node.type === "note";
  return (
    <section className="class-layout-inspector-panel">
      <header>
        <Icon name={layoutIcon(node.type)} />
        <div>
          <h3>{layoutTitle(node.type)}</h3>
          <p>{t("schema.layout_element")}</p>
        </div>
      </header>
      {hasSettings ? (
        <>
          <label>
            {t("schema.caption")}
            <StudioInput value={node.title ?? ""} onChange={(event) => onPatch({ title: event.target.value })} />
          </label>
          <label>
            {t("schema.translation_key")}
            <StudioInput value={node.title_key ?? ""} onChange={(event) => onPatch({ title_key: event.target.value })} />
          </label>
          <label>
            {t("schema.note")}
            <StudioInput value={node.tooltip ?? ""} onChange={(event) => onPatch({ tooltip: event.target.value })} />
          </label>
          <label>
            {t("schema.hint_key_short")}
            <StudioInput value={node.tooltip_key ?? ""} onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
          </label>
        </>
      ) : (
        <p className="hint">{t("schema.no_extra_settings")}</p>
      )}
      <StudioButton variant="danger" onClick={onRemove}>{t("schema.remove_layout_element")}</StudioButton>
    </section>
  );
}

function makeLayoutNode(type: PaletteType | "tab", tabNumber = 1): ClassLayoutNode {
  switch (type) {
    case "tabs":
      return { type, children: [makeLayoutNode("tab")] };
    case "tab":
      return { type, title: `Tab ${tabNumber}`, children: [] };
    case "panel":
      return { type, title: "Panel", children: [] };
    case "group":
      return { type, title: t("schema.group"), children: [] };
    case "localizedfields":
      return { type, title: t("schema.localizedfields"), children: [] };
    case "heading":
      return { type, title: t("schema.heading") };
    case "note":
      return { type, title: t("schema.note") };
    default:
      return { type };
  }
}

function layoutTitle(type: ClassLayoutNode["type"]): string {
  switch (type) {
    case "field":
      return t("schema.field");
    case "tabs":
      return t("schema.tabgroup");
    case "tab":
      return t("schema.tab");
    case "panel":
      return t("schema.panel");
    case "group":
      return t("schema.group");
    case "localizedfields":
      return t("schema.localizedfields");
    case "heading":
      return t("schema.heading");
    case "note":
      return t("schema.note");
    case "separator":
      return t("schema.divider");
  }
}

function layoutIcon(type: ClassLayoutNode["type"]): string {
  switch (type) {
    case "tabs":
    case "tab":
      return "menu";
    case "panel":
    case "group":
    case "localizedfields":
      return "folder";
    case "heading":
      return "description";
    case "note":
      return "notifications";
    case "separator":
      return "description";
    case "field":
      return "description";
  }
}

function canContain(type: ClassLayoutNode["type"]): boolean {
  return type === "tabs" || type === "tab" || type === "panel" || type === "group" || type === "localizedfields";
}

function groupFieldTypes(fieldTypes: FieldType[]): { label: string; types: FieldType[] }[] {
 // editor-style grouping of the field type palette: text,
  // numbers, dates & times, selection, relations, media,
  // structured data, geo, languages, CRM — every built-in type
  // lands in exactly one curated group; bundles' custom types
  // fall through to the descriptor groups / "Other" below.
  const definitions: { label: string; names: string[] }[] = [
    { label: t("fields.group_text"), names: ["input", "textarea", "wysiwyg", "password", "urlslug"] },
    { label: t("fields.group_numbers"), names: ["number", "slider", "quantityvalue"] },
    { label: t("fields.group_dates_times"), names: ["date", "datetime", "time", "daterange"] },
    { label: t("fields.group_select"), names: ["checkbox", "select", "multiselect"] },
    { label: t("fields.group_relations"), names: ["relation", "relations", "link"] },
    { label: t("fields.group_media"), names: ["asset", "assets"] },
    { label: t("fields.group_structured"), names: ["fieldcollection"] },
    { label: t("fields.group_geo"), names: ["country", "countries"] },
    { label: t("fields.group_languages"), names: ["language", "languages"] },
    { label: "CRM", names: ["firstname", "lastname", "email", "gender", "newsletteractive", "newsletterconfirmed"] },
  ];
  const remaining = new Set(fieldTypes);
  const groups = definitions.flatMap(({ label, names }) => {
    const types = names.flatMap((name) => {
      const match = fieldTypes.find((fieldType) => fieldType.name === name);
      if (!match) {
        return [];
      }
      remaining.delete(match);
      return [match];
    });
    return types.length > 0 ? [{ label, types }] : [];
  });
  if (remaining.size > 0) {
    groups.push({ label: t("fields.group_other"), types: [...remaining].sort((left, right) => left.name.localeCompare(right.name)) });
  }
  return groups;
}

function fieldTypeLabel(name: string): string {
  // Every built-in type has a catalog label (fields.type_<name> in
  // all five UI languages); custom bundle types keep their
  // descriptor label from the registry when present.
  const key = `fields.type_${name}`;
  const translated = t(key);
  if (translated !== key) {
    return translated;
  }
  const legacy: Record<string, string> = {
    firstname: t("fields.preset_firstname"),
    lastname: t("fields.preset_lastname"),
    email: t("fields.preset_email"),
    gender: t("fields.preset_gender"),
    newsletteractive: t("fields.preset_newsletter_active"),
    newsletterconfirmed: t("fields.preset_newsletter_confirmed"),
  };
  return legacy[name] ?? name;
}

function readDragItem(raw: string): LayoutDragItem | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) {
      return null;
    }
    if (
      value.kind === "move" &&
      Array.isArray(value.path) &&
      value.path.every((part) => typeof part === "number" && Number.isInteger(part) && part >= 0)
    ) {
      return { kind: "move", path: value.path };
    }
    if (value.kind === "field" && typeof value.field === "string" && value.field !== "") {
      return { kind: "field", field: value.field };
    }
  } catch {
    return null;
  }
  return null;
}

function nodeAtPath(nodes: ClassLayoutNode[], path: number[]): ClassLayoutNode | null {
  let current = nodes;
  let node: ClassLayoutNode | undefined;
  for (const index of path) {
    node = current[index];
    if (!node) {
      return null;
    }
    current = node.children ?? [];
  }
  return node ?? null;
}

function findNodePath(
  nodes: ClassLayoutNode[],
  predicate: (node: ClassLayoutNode) => boolean,
  parentPath: number[] = [],
): number[] | null {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const path = [...parentPath, index];
    if (predicate(node)) {
      return path;
    }
    const childPath = findNodePath(node.children ?? [], predicate, path);
    if (childPath) {
      return childPath;
    }
  }
  return null;
}

function updateNodeAtPath(
  nodes: ClassLayoutNode[],
  path: number[],
  update: (node: ClassLayoutNode) => ClassLayoutNode,
): ClassLayoutNode[] {
  const [index, ...rest] = path;
  return nodes.map((node, position) => {
    if (position !== index) {
      return node;
    }
    if (rest.length === 0) {
      return update(node);
    }
    return { ...node, children: updateNodeAtPath(node.children ?? [], rest, update) };
  });
}

function removeNodeAtPath(nodes: ClassLayoutNode[], path: number[]): ClassLayoutNode[] {
  const [index, ...parentPath] = path;
  if (parentPath.length === 0) {
    return nodes.filter((_, position) => position !== index);
  }
  return nodes.map((node, position) =>
    position === parentPath[0]
      ? { ...node, children: removeNodeAtPath(node.children ?? [], parentPath.slice(1).concat(index)) }
      : node,
  );
}

function samePath(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((index, depth) => index === right[depth]);
}

function togglePath(paths: Set<string>, path: string): Set<string> {
  const next = new Set(paths);
  if (next.has(path)) {
    next.delete(path);
  } else {
    next.add(path);
  }
  return next;
}

function expandPath(paths: Set<string>, path: number[]): Set<string> {
  const next = new Set(paths);
  path.forEach((_, index) => next.delete(path.slice(0, index + 1).join(".")));
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

