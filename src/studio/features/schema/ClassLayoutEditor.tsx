import { useMemo, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import type { FieldType } from "../../../api/endpoints";
import type { Class, ClassLayoutNode } from "../../../api/types";
import { useT } from "../../i18n";
import { TreeContextMenu, type MenuItem } from "../../tree/SidebarSection";
import { Icon } from "../../ui/Icon";
import { IconPicker } from "../../ui/IconPicker";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
import { showDrop } from "../../ui/dragDrop";
import {
  FieldInspector,
  fieldTypeLabel,
  groupFieldTypes,
  typeChangePatch,
  type EditableField,
} from "./FieldInspector";
import { LayoutInspector } from "./LayoutInspector";
import {
  applyLayoutDrop,
  collectLayoutFields,
  type LayoutDragItem,
  type LayoutDropTarget,
} from "./classLayoutTree";
import {
  canContain,
  dragType,
  expandPath,
  findNodePath,
  layoutIcon,
  layoutTitle,
  makeLayoutNode,
  nodeAtPath,
  readDragItem,
  removeNodeAtPath,
  samePath,
  togglePath,
  updateNodeAtPath,
  type PaletteType,
  type Selection,
  type TreeTarget,
} from "./layoutTree";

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
                  <label className="class-layout-check">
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
