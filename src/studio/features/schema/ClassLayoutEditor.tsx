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

export interface EditableField {
  name: string;
  type: string;
  required: boolean;
  localized: boolean;
  options: string;
  allowed_classes: string;
  allowed: string;
  allowed_asset_types: string;
  allowed_document_types: string;
  title: string;
  title_key: string;
  tooltip: string;
  tooltip_key: string;
  width: string;
}

interface Props {
  className: string;
  classKey: string;
  groupName: string;
  fields: EditableField[];
  fieldTypes: FieldType[];
  classes: Class[] | null;
  collectionKeys: string[];
  layout: ClassLayoutNode[];
  onClassChange: (patch: { name?: string; groupName?: string; key?: string }) => void;
  kindLabel?: string; // "Klasse" (default) or "Feldsammlung"
  keyEditable?: boolean;
  hideGroup?: boolean;
  allowLocalized?: boolean;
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
const layoutTools: { type: PaletteType; label: string }[] = [
  { type: "localizedfields", label: "Lokalisierte Felder" },
  { type: "group", label: "Gruppe" },
  { type: "panel", label: "Panel" },
  { type: "tabs", label: "Tab-Gruppe" },
  { type: "heading", label: "Überschrift" },
  { type: "note", label: "Hinweis" },
  { type: "separator", label: "Trenner" },
];

export function ClassLayoutEditor({
  className,
  classKey,
  groupName,
  fields,
  fieldTypes,
  classes,
  collectionKeys,
  layout,
  onClassChange,
  kindLabel = "Klasse",
  keyEditable = false,
  hideGroup = false,
  allowLocalized = true,
  onChange,
  onAddField,
  onPatchField,
  onRemoveField,
}: Props) {
  const [selected, setSelected] = useState<Selection>({ kind: "class" });
  const [menu, setMenu] = useState<{ x: number; y: number; target: TreeTarget } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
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
    setDropTarget(null);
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
      : [{ label: "Einstellungen öffnen", action: () => openTarget(target) }];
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
        label: "Typ umwandeln",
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
        label: "Feld anlegen",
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
    const layoutItems = layoutTools
      .filter((tool) => (tool.type !== "tabs" || !isTabsContainer) && (allowLocalized || tool.type !== "localizedfields"))
      .map((tool) => ({
        label: tool.label,
        action: () => addLayoutNode(tool.type, target),
      }));
    if (!isTabsContainer && isStructural) {
      items.push({ label: "Layout-Element anlegen", children: layoutItems });
    }

    if (target.kind === "layout" && targetNode) {
      if (targetNode.type === "field" && targetNode.field) {
        items.push(
          { label: "Aus Layout lösen", action: () => removeNode(target.path) },
          { label: "Feld löschen", danger: true, action: () => removeFieldByName(targetNode.field!) },
        );
      } else {
        items.push({
          label: "Layout-Element entfernen",
          danger: true,
          action: () => removeNode(target.path),
        });
      }
    } else if (target.kind === "unplaced") {
      items.push({
        label: "Ins Layout einfügen",
        action: () => placeUnplacedField(target.name),
      });
      items.push({
        label: "Feld löschen",
        danger: true,
        action: () => removeFieldByName(target.name),
      });
    }
    return items;
  };

  const renderDropMarker = (parentPath: number[], index: number, key: string) => (
    <li
      key={key}
      className={`class-layout-tree-drop${dropTarget === key ? " is-active" : ""}`}
      aria-label="Hier ablegen"
      onDragOver={(event) => {
        event.preventDefault();
        setDropTarget(key);
      }}
      onDragLeave={() => setDropTarget((current) => current === key ? null : current)}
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
      const rowKey = `into:${pathKey}`;
      const dropTargetForNode = expandable
        ? { parentPath: path, index: childNodes.length }
        : { parentPath, index: index + 1 };
      return [
        renderDropMarker(parentPath, index, `before:${pathKey}`),
        <li key={`node:${pathKey}`} className="class-layout-tree-node">
          <div
            className={`tree-row class-layout-tree-row${selectedHere ? " is-selected" : ""}${dropTarget === rowKey ? " tree-drag-over" : ""}`}
            onDragOver={expandable ? (event) => {
              event.preventDefault();
              setDropTarget(rowKey);
            } : undefined}
            onDragLeave={expandable ? () => setDropTarget((current) => current === rowKey ? null : current) : undefined}
            onDrop={expandable ? (event) => dropAt(event, dropTargetForNode) : undefined}
          >
            {expandable ? (
              <button
                type="button"
                className="tree-toggle"
                aria-expanded={expanded}
                aria-label={expanded ? "Einklappen" : "Ausklappen"}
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
              onDragEnd={() => setDropTarget(null)}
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
          onDragEnd={() => setDropTarget(null)}
        >
          <Icon name="description" />
          <span>{field.title.trim() || field.name}</span>
          <small>{field.type}</small>
        </button>
      </div>
    </li>
  );

  return (
    <section className="class-layout-editor" aria-label="Klassenstruktur">
      <div className="class-designer">
        <aside className="class-designer-sidebar" aria-label="Klassen-Navigation">
          <div className="class-layout-tree-heading">
            <h3>Klassenstruktur</h3>
            <span>{fields.length} Felder</span>
          </div>
          <p className="class-layout-tree-hint">Rechtsklick: anlegen und verwalten · Ziehen: verschieben</p>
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
                  <span>{className || `Neue ${kindLabel}`}</span>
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
                        <span>Nicht platziert</span>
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
                <Icon name="category" />
                <div>
                  <h3>Grundeinstellungen</h3>
                  <p>Identität{hideGroup ? "" : " und Gruppierung"} der {kindLabel}</p>
                </div>
              </header>
              <label>
                {kindLabel === "Klasse" ? "Klassenname" : "Titel"}
                <input value={className} onChange={(event) => onClassChange({ name: event.target.value })} />
              </label>
              {!hideGroup && (
                <label>
                  Gruppe
                  <input
                    value={groupName}
                    placeholder="Optional"
                    onChange={(event) => onClassChange({ groupName: event.target.value })}
                  />
                </label>
              )}
              {(classKey || keyEditable) && (
                <label>
                  {kindLabel}-Key
                  <input
                    value={classKey}
                    readOnly={!keyEditable}
                    onChange={(event) => onClassChange({ key: event.target.value })}
                  />
                </label>
              )}
            </section>
          )}
          {selectedField && (
            <FieldInspector
              field={selectedField}
              fieldTypes={fieldTypes}
              classes={classes}
              collectionKeys={collectionKeys}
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
            <p className="hint">Dieses Element ist nicht mehr vorhanden.</p>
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
  onPatch,
  onRemove,
  onPlace,
}: {
  field: EditableField;
  fieldTypes: FieldType[];
  classes: Class[] | null;
  collectionKeys: string[];
  onPatch: (patch: Partial<EditableField>) => void;
  onRemove: () => void;
  onPlace?: () => void;
}) {
  const isRelation = field.type === "relation" || field.type === "relations";
  const isAsset = field.type === "asset" || field.type === "assets";
  const optionsRequired = fieldTypes.find((type) => type.name === field.type)?.requires_options ?? false;
  const optionsLabel = field.type === "fieldcollection" ? "Feldsammlungen" : "Auswahloptionen";

  return (
    <section className="class-layout-inspector-panel class-layout-field-inspector">
      <header>
        <Icon name="description" />
        <div>
          <h3>Feldeinstellungen</h3>
          <p>{field.name} · {field.type}</p>
        </div>
      </header>
      {onPlace && <button type="button" onClick={onPlace}>Ins Layout einfügen</button>}
      <label>
        Feldname
        <input value={field.name} onChange={(event) => onPatch({ name: event.target.value })} />
      </label>
      <label className="class-layout-check">
        <input type="checkbox" checked={field.required} onChange={(event) => onPatch({ required: event.target.checked })} />
        Pflichtfeld
      </label>
      {field.localized && <p className="hint">Mehrsprachig; die Sprache wird im Objektformular gewählt.</p>}
      {isRelation && (
        <RelationRestrictions field={field} classes={classes} onPatch={onPatch} />
      )}
      {isAsset && (
        <RestrictionSelector
          title="Erlaubte Asset-Typen"
          options={[["image", "Bilder"], ["document", "Dokumente"], ["video", "Videos"], ["audio", "Audio"], ["other", "Sonstige Dateien"]]}
          value={field.allowed}
          onChange={(allowed) => onPatch({ allowed })}
        />
      )}
      {optionsRequired && (
        <label>
          {optionsLabel}
          <input
            value={field.options}
            placeholder={field.type === "fieldcollection" ? "Feldsammlungs-Keys" : "Werte, durch Komma getrennt"}
            list={field.type === "fieldcollection" ? "class-layout-collection-keys" : undefined}
            onChange={(event) => onPatch({ options: event.target.value })}
          />
        </label>
      )}
      <datalist id="class-layout-collection-keys">
        {collectionKeys.map((key) => <option key={key} value={key} />)}
      </datalist>
      <label>
        Label (Fallback)
        <input value={field.title} onChange={(event) => onPatch({ title: event.target.value })} />
      </label>
      <label>
        Label-Übersetzungsschlüssel
        <input value={field.title_key} placeholder="z. B. artikel.titel" onChange={(event) => onPatch({ title_key: event.target.value })} />
      </label>
      <label>
        Hinweis (Fallback)
        <input value={field.tooltip} onChange={(event) => onPatch({ tooltip: event.target.value })} />
      </label>
      <label>
        Hinweis-Übersetzungsschlüssel
        <input value={field.tooltip_key} placeholder="z. B. artikel.titel.hinweis" onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
      </label>
      <label>
        Feldbreite
        <select value={field.width} onChange={(event) => onPatch({ width: event.target.value })}>
          <option value="">Voll</option>
          <option value="half">Halb</option>
          <option value="third">Drittel</option>
        </select>
      </label>
      <button type="button" className="context-danger" onClick={onRemove}>Feld löschen</button>
    </section>
  );
}

const relationKinds = [
  ["object", "Objekte"],
  ["asset", "Assets"],
  ["document", "Seiten und Dokumente"],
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
  const [expanded, setExpanded] = useState<RelationKind | null>(null);
  const selected = field.allowed.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-relation-restrictions">
      <legend>Erlaubte Elementarten</legend>
      <p className="hint">Elementart auswählen und für ihre Untertypen aufklappen. Ohne Einschränkung sind alle erlaubt.</p>
      <p className="hint">Bestehende Referenzen werden beim Ändern der Einschränkungen noch nicht geprüft.</p>
      {relationKinds.map(([kind, label]) => {
        const allowed = selected.length === 0 || selected.includes(kind);
        const open = expanded === kind;
        return (
          <div className="class-layout-relation-kind" key={kind}>
            <div className="class-layout-relation-kind-heading">
              <input
                type="checkbox"
                aria-label={`${label} erlauben`}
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
                {!allowed && <p className="hint">Diese Elementart ist nicht erlaubt. Ihre Filter bleiben erhalten.</p>}
                {kind === "object" && (
                  <AllowedClassesSelector
                    classes={classes}
                    value={field.allowed_classes}
                    onChange={(allowed_classes) => onPatch({ allowed_classes })}
                  />
                )}
                {kind === "asset" && (
                  <RestrictionSelector
                    title="Erlaubte Asset-Typen"
                    options={[["image", "Bilder"], ["document", "Dokumente"], ["video", "Videos"], ["audio", "Audio"], ["other", "Sonstige Dateien"]]}
                    value={field.allowed_asset_types}
                    onChange={(allowed_asset_types) => onPatch({ allowed_asset_types })}
                  />
                )}
                {kind === "document" && (
                  <RestrictionSelector
                    title="Erlaubte Seitentypen"
                    options={[["page", "Seiten"], ["snippet", "Snippets"], ["link", "Links"], ["email", "E-Mails"]]}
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
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>{title}</legend>
      <p className="hint">Keine Auswahl bedeutet: alle erlaubt.</p>
      {options.map(([key, label]) => (
        <label key={key} className="class-layout-check">
          <input type="checkbox" checked={selected.includes(key)} onChange={(event) => {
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
  const selected = value.split(",").map((part) => part.trim()).filter(Boolean);
  const matches = (entry: Class, candidate: string) => candidate === entry.key || candidate === entry.name;
  const unknown = selected.filter((candidate) => !classes?.some((entry) => matches(entry, candidate)));

  const toggle = (values: string[], checked: boolean, replacement: string) => {
    onChange(updateAllowedClasses(value, values, checked, replacement));
  };

  return (
    <fieldset className="class-layout-allowed-classes">
      <legend>Erlaubte Objektklassen</legend>
      <p className="hint">Keine Auswahl bedeutet: alle Objektklassen sind erlaubt.</p>
      <p className="hint">Bestehende Objektwerte werden erst beim nächsten Speichern geprüft.</p>
      {classes === null ? (
        <p className="hint">Klassen werden geladen …</p>
      ) : (
        <>
          {classes.map((entry) => {
            const key = entry.key || entry.name;
            const aliases = [entry.name, key];
            return (
              <label className="class-layout-check" key={entry.id}>
                <input
                  type="checkbox"
                  checked={selected.some((candidate) => matches(entry, candidate))}
                  onChange={(event) => toggle(aliases, event.target.checked, key)}
                />
                {entry.name}
              </label>
            );
          })}
          {unknown.map((candidate) => (
            <label className="class-layout-check" key={candidate}>
              <input
                type="checkbox"
                checked
                onChange={(event) => toggle([candidate], event.target.checked, candidate)}
              />
              {candidate} (Klasse nicht gefunden)
            </label>
          ))}
          {classes.length === 0 && <p className="hint">Keine Klassen vorhanden.</p>}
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
  const hasSettings = node.type === "tab" || node.type === "panel" || node.type === "group" ||
    node.type === "localizedfields" || node.type === "heading" || node.type === "note";
  return (
    <section className="class-layout-inspector-panel">
      <header>
        <Icon name={layoutIcon(node.type)} />
        <div>
          <h3>{layoutTitle(node.type)}</h3>
          <p>Layout-Element</p>
        </div>
      </header>
      {hasSettings ? (
        <>
          <label>
            Beschriftung
            <input value={node.title ?? ""} onChange={(event) => onPatch({ title: event.target.value })} />
          </label>
          <label>
            Übersetzungsschlüssel
            <input value={node.title_key ?? ""} onChange={(event) => onPatch({ title_key: event.target.value })} />
          </label>
          <label>
            Hinweis
            <input value={node.tooltip ?? ""} onChange={(event) => onPatch({ tooltip: event.target.value })} />
          </label>
          <label>
            Hinweis-Schlüssel
            <input value={node.tooltip_key ?? ""} onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
          </label>
        </>
      ) : (
        <p className="hint">Dieses Layout-Element hat keine zusätzlichen Einstellungen.</p>
      )}
      <button type="button" className="context-danger" onClick={onRemove}>Layout-Element entfernen</button>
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
      return { type, title: "Gruppe", children: [] };
    case "localizedfields":
      return { type, title: "Lokalisierte Felder", children: [] };
    case "heading":
      return { type, title: "Überschrift" };
    case "note":
      return { type, title: "Hinweis" };
    default:
      return { type };
  }
}

function layoutTitle(type: ClassLayoutNode["type"]): string {
  switch (type) {
    case "field":
      return "Feld";
    case "tabs":
      return "Tab-Gruppe";
    case "tab":
      return "Tab";
    case "panel":
      return "Panel";
    case "group":
      return "Gruppe";
    case "localizedfields":
      return "Lokalisierte Felder";
    case "heading":
      return "Überschrift";
    case "note":
      return "Hinweis";
    case "separator":
      return "Trenner";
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
  const definitions: { label: string; names: string[] }[] = [
    { label: "Text", names: ["input", "textarea", "wysiwyg"] },
    { label: "Zahlen", names: ["number"] },
    { label: "Datum", names: ["date", "datetime", "time"] },
    { label: "Auswahl", names: ["checkbox", "select", "multiselect"] },
    { label: "Relationen", names: ["relation", "relations"] },
    { label: "Medien", names: ["asset", "assets"] },
    { label: "Strukturierte Daten", names: ["fieldcollection"] },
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
    groups.push({ label: "Weitere", types: [...remaining].sort((left, right) => left.name.localeCompare(right.name)) });
  }
  return groups;
}

function fieldTypeLabel(name: string): string {
  const labels: Record<string, string> = {
    firstname: "Vorname",
    lastname: "Nachname",
    email: "E-Mail",
    gender: "Geschlecht",
    newsletteractive: "Newsletter aktiv",
    newsletterconfirmed: "Newsletter bestätigt",
  };
  return labels[name] ?? name;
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

