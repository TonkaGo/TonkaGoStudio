// Shared grouping by group name: one implementation for the
// classes sidebar (collapsible groups), the thumbnail sidebars
// and the "create object" context menus, so all of them present
// the same order — groups sorted by name (ungrouped last),
// entries sorted by label inside each group.
import type { Class } from "../../../api/types";

export interface NamedGroup<T> {
  /** Group name; "" = ungrouped (rendered without a heading row). */
  name: string;
  items: T[];
}

export interface ClassGroup {
  /** Group name; "" = ungrouped (rendered without a heading row). */
  name: string;
  classes: Class[];
}

export function groupByGroupName<T>(
  items: T[],
  nameOf: (item: T) => string,
  labelOf: (item: T) => string,
): NamedGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = nameOf(item).trim();
    const bucket = groups.get(name);
    if (bucket) {
      bucket.push(item);
    } else {
      groups.set(name, [item]);
    }
  }
  return [...groups.entries()]
    .map(([name, rows]) => ({
      name,
      items: [...rows].sort((a, b) => labelOf(a).localeCompare(labelOf(b))),
    }))
    .sort((a, b) => {
      // Ungrouped always last (ReferenceCMS keeps it at the bottom too).
      if (a.name === "") return b.name === "" ? 0 : 1;
      if (b.name === "") return -1;
      return a.name.localeCompare(b.name);
    });
}

export function groupClasses(classes: Class[]): ClassGroup[] {
  return groupByGroupName(
    classes,
    (classRow) => classRow.group_name ?? "",
    (classRow) => classRow.name,
  ).map((group) => ({ name: group.name, classes: group.items }));
}

/** Group name of the class with the given id ("" when unknown). */
export function groupNameOfClass(classes: Class[], classId: number | string): string {
  const found = classes.find((candidate) => String(candidate.id) === String(classId));
  return found ? (found.group_name ?? "").trim() : "";
}
