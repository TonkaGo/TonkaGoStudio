// Pure operations on the layout tree of a class.
import type { ClassLayoutNode } from "../../../api/types";
import { t } from "../../i18n";
import type { LayoutDragItem } from "./classLayoutTree";

export type Selection =
  | { kind: "class" }
  | { kind: "layout"; path: number[] }
  | { kind: "unplaced"; name: string };

export type TreeTarget =
  | { kind: "class" }
  | { kind: "layout"; path: number[] }
  | { kind: "unplaced"; name: string };

export type PaletteType = Exclude<ClassLayoutNode["type"], "field" | "tab">;

export const dragType = "application/x-tonkago-layout";

export function makeLayoutNode(type: PaletteType | "tab", tabNumber = 1): ClassLayoutNode {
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

export function layoutTitle(type: ClassLayoutNode["type"]): string {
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

export function layoutIcon(type: ClassLayoutNode["type"]): string {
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

export function canContain(type: ClassLayoutNode["type"]): boolean {
  return type === "tabs" || type === "tab" || type === "panel" || type === "group" || type === "localizedfields";
}

export function readDragItem(raw: string): LayoutDragItem | null {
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

export function nodeAtPath(nodes: ClassLayoutNode[], path: number[]): ClassLayoutNode | null {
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

export function findNodePath(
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

export function updateNodeAtPath(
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

export function removeNodeAtPath(nodes: ClassLayoutNode[], path: number[]): ClassLayoutNode[] {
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

export function samePath(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((index, depth) => index === right[depth]);
}

export function togglePath(paths: Set<string>, path: string): Set<string> {
  const next = new Set(paths);
  if (next.has(path)) {
    next.delete(path);
  } else {
    next.add(path);
  }
  return next;
}

export function expandPath(paths: Set<string>, path: number[]): Set<string> {
  const next = new Set(paths);
  path.forEach((_, index) => next.delete(path.slice(0, index + 1).join(".")));
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
