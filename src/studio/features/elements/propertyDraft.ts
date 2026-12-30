import type { ElementProperty } from "../../../api/elements";

/** Keys of the own properties that differ from the stored ones. Inherited
 *  properties are read-only here and never count as a change. */
export function changedPropertyKeys(staged: ElementProperty[], stored: ElementProperty[]): Set<string> {
  const changed = new Set<string>();
  for (const entry of staged) {
    if (entry.inherited) continue;
    const original = stored.find((candidate) => candidate.key === entry.key && !candidate.inherited);
    if (!original || original.data !== entry.data || original.inheritable !== entry.inheritable || original.type !== entry.type) {
      changed.add(entry.key);
    }
  }
  return changed;
}
