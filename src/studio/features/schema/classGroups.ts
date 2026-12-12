// Shared grouping of object classes by their group_name: one
// implementation for the classes sidebar (collapsible groups) and
// the "create object" context menus (group submenus), so both
// present the same order — groups sorted by name (ungrouped last),
// classes sorted by name inside each group.
import type { Class } from "../../../api/types";

export interface ClassGroup {
  /** Group name; "" = ungrouped (rendered without a heading row). */
  name: string;
  classes: Class[];
}

export function groupClasses(classes: Class[]): ClassGroup[] {
  const groups = new Map<string, Class[]>();
  for (const classRow of classes) {
    const name = (classRow.group_name ?? "").trim();
    const bucket = groups.get(name);
    if (bucket) {
      bucket.push(classRow);
    } else {
      groups.set(name, [classRow]);
    }
  }
  const sorted = [...groups.entries()]
    .map(([name, rows]) => ({
      name,
      classes: [...rows].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => {
      // Ungrouped always last (ReferenceCMS keeps it at the bottom too).
      if (a.name === "") return b.name === "" ? 0 : 1;
      if (b.name === "") return -1;
      return a.name.localeCompare(b.name);
    });
  return sorted;
}

/** Group name of the class with the given id ("" when unknown). */
export function groupNameOfClass(classes: Class[], classId: number | string): string {
  const found = classes.find((candidate) => String(candidate.id) === String(classId));
  return found ? (found.group_name ?? "").trim() : "";
}
