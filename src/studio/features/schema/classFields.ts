// Fields of classes and field collections: conversion between the stored
// definition and the form, and the edits both editors share.
import type { Dispatch, SetStateAction } from "react";

import type { ClassField, ClassLayoutNode } from "../../../api/types";
import type { EditableField } from "./ClassLayoutEditor";
import { editableRules, ruleDefinition } from "./fieldRules";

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

// toDefinition returns the stored form of a field. Only classes know localized
// fields, so ClassTab adds that flag itself.
export function toDefinition(field: EditableField): ClassField {
  const definition: ClassField = {
    name: field.name.trim(),
    type: field.type,
  };
  if (field.required) definition.required = true;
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
}

// fieldEdits returns the changes of the field list. Renaming and removing also
// update the layout. touch marks the editor as changed.
export function fieldEdits(
  fields: EditableField[],
  setFields: Dispatch<SetStateAction<EditableField[]>>,
  setLayout: Dispatch<SetStateAction<ClassLayoutNode[]>>,
  touch: () => void,
) {
  return {
    patchField: (index: number, patch: Partial<EditableField>) => {
      const oldName = fields[index]?.name;
      const newName = patch.name;
      if (newName !== undefined && oldName && newName !== oldName) {
        setLayout((current) => renameLayoutField(current, oldName, newName));
      }
      setFields((current) => current.map((field, position) => (position === index ? { ...field, ...patch } : field)));
      touch();
    },
    removeField: (name: string) => {
      setFields((current) => current.filter((field) => field.name !== name));
      setLayout((current) => removeLayoutField(current, name));
      touch();
    },
    addField: (type: string) => {
      const name = nextFieldName(fields);
      setFields((current) => [...current, toEditable({ name, type })]);
      touch();
      return name;
    },
  };
}

function renameLayoutField(layout: ClassLayoutNode[], oldName: string, newName: string): ClassLayoutNode[] {
  return layout.map((node) => ({
    ...node,
    field: node.field === oldName ? newName : node.field,
    children: node.children ? renameLayoutField(node.children, oldName, newName) : undefined,
  }));
}

function removeLayoutField(layout: ClassLayoutNode[], fieldName: string): ClassLayoutNode[] {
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

export function collectLocalizedLayoutFields(nodes: ClassLayoutNode[], inside = false): Set<string> {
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

function nextFieldName(fields: EditableField[]): string {
  const names = new Set(fields.map((field) => field.name));
  let suffix = fields.length + 1;
  while (names.has(`feld_${suffix}`)) {
    suffix += 1;
  }
  return `feld_${suffix}`;
}

function splitList(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}
