import type { ClassLayoutNode } from "../../../api/types";

export type LayoutDragItem =
  | { kind: "palette"; node: ClassLayoutNode }
  | { kind: "field-type"; fieldType: string }
  | { kind: "field"; field: string }
  | { kind: "move"; path: number[] };

export interface LayoutDropTarget {
  parentPath: number[];
  index: number;
}

export function applyLayoutDrop(
  layout: ClassLayoutNode[],
  item: LayoutDragItem,
  target: LayoutDropTarget,
): ClassLayoutNode[] | null {
  let nextLayout = layout;
  let node: ClassLayoutNode;
  let parentPath = [...target.parentPath];
  let index = target.index;

  if (item.kind === "move") {
    const source = nodeAtPath(layout, item.path);
    if (!source || isPathPrefix(item.path, parentPath)) {
      return null;
    }

    const sourceParent = item.path.slice(0, -1);
    const sourceIndex = item.path[item.path.length - 1];
    const removed = removeAtPath(layout, item.path);
    if (!removed) {
      return null;
    }
    node = removed.node;
    nextLayout = removed.layout;
    parentPath = adjustPathAfterRemoval(parentPath, sourceParent, sourceIndex);
    if (samePath(sourceParent, target.parentPath) && sourceIndex < index) {
      index -= 1;
    }
  } else if (item.kind === "field") {
    node = { type: "field", field: item.field };
  } else if (item.kind === "field-type") {
    return null;
  } else {
    node = cloneNode(item.node);
  }

  const parent = parentPath.length > 0 ? nodeAtPath(nextLayout, parentPath) : null;
  if (parentPath.length > 0 && !parent) {
    return null;
  }
  if (parent && !canContain(parent.type)) {
    return null;
  }
  if ((parent?.type === "tabs") !== (node.type === "tab")) {
    return null;
  }
  if (
    node.type === "field" &&
    (!node.field || collectLayoutFields(nextLayout).includes(node.field))
  ) {
    return null;
  }

  const children = parent?.children ?? nextLayout;
  if (index < 0 || index > children.length) {
    return null;
  }
  return insertAtPath(nextLayout, parentPath, index, node);
}

export function collectLayoutFields(nodes: ClassLayoutNode[]): string[] {
  return nodes.flatMap((node) =>
    node.type === "field" ? [node.field ?? ""] : collectLayoutFields(node.children ?? []),
  );
}

export function moveLayoutNode(
  nodes: ClassLayoutNode[],
  path: number[],
  direction: -1 | 1,
): ClassLayoutNode[] {
  if (path.length === 0) {
    return nodes;
  }
  const index = path[path.length - 1];
  const parentPath = path.slice(0, -1);
  const parent = parentPath.length > 0 ? nodeAtPath(nodes, parentPath) : null;
  const siblings = parent?.children ?? nodes;
  const target = index + direction;
  if ((parentPath.length > 0 && !parent) || target < 0 || target >= siblings.length) {
    return nodes;
  }
  const reordered = [...siblings];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return updateChildrenAtPath(nodes, parentPath, () => reordered);
}

function canContain(type: ClassLayoutNode["type"]): boolean {
  return type === "tabs" || type === "tab" || type === "panel" || type === "group" || type === "localizedfields";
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

function removeAtPath(
  nodes: ClassLayoutNode[],
  path: number[],
): { layout: ClassLayoutNode[]; node: ClassLayoutNode } | null {
  if (path.length === 0) {
    return null;
  }
  const [index, ...parentPath] = path;
  const parent = parentPath.length > 0 ? nodeAtPath(nodes, parentPath) : null;
  const siblings = parent?.children ?? nodes;
  const node = siblings[index];
  if (!node || (parentPath.length > 0 && !parent)) {
    return null;
  }

  const update = (current: ClassLayoutNode[], remaining: number[]): ClassLayoutNode[] => {
    if (remaining.length === 0) {
      return current.filter((_, position) => position !== index);
    }
    const [parentIndex, ...rest] = remaining;
    return current.map((candidate, position) =>
      position === parentIndex
        ? { ...candidate, children: update(candidate.children ?? [], rest) }
        : candidate,
    );
  };

  return { layout: update(nodes, [...parentPath]), node };
}

function insertAtPath(
  nodes: ClassLayoutNode[],
  parentPath: number[],
  index: number,
  node: ClassLayoutNode,
): ClassLayoutNode[] | null {
  if (parentPath.length === 0) {
    return [...nodes.slice(0, index), node, ...nodes.slice(index)];
  }
  const [parentIndex, ...rest] = parentPath;
  const parent = nodes[parentIndex];
  if (!parent || !canContain(parent.type)) {
    return null;
  }
  const children = parent.children ?? [];
  const nextChildren = insertAtPath(children, rest, index, node);
  if (!nextChildren) {
    return null;
  }
  return nodes.map((candidate, position) =>
    position === parentIndex ? { ...candidate, children: nextChildren } : candidate,
  );
}

function adjustPathAfterRemoval(path: number[], sourceParent: number[], sourceIndex: number): number[] {
  const next = [...path];
  if (
    next.length > sourceParent.length &&
    sourceParent.every((index, depth) => next[depth] === index) &&
    next[sourceParent.length] > sourceIndex
  ) {
    next[sourceParent.length] -= 1;
  }
  return next;
}

function isPathPrefix(prefix: number[], path: number[]): boolean {
  return prefix.length <= path.length && prefix.every((index, depth) => path[depth] === index);
}

function samePath(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((index, depth) => index === right[depth]);
}

function cloneNode(node: ClassLayoutNode): ClassLayoutNode {
  return {
    ...node,
    children: node.children?.map(cloneNode),
  };
}

function updateChildrenAtPath(
  nodes: ClassLayoutNode[],
  path: number[],
  update: (children: ClassLayoutNode[]) => ClassLayoutNode[],
): ClassLayoutNode[] {
  if (path.length === 0) {
    return update(nodes);
  }
  const [index, ...rest] = path;
  return nodes.map((node, position) =>
    position === index ? { ...node, children: updateChildrenAtPath(node.children ?? [], rest, update) } : node,
  );
}
