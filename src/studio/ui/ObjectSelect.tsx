import { useEffect, useState, type ReactNode } from "react";

import { objectGrid, type ObjectGridRow } from "../../api/endpoints";
import { useT } from "../i18n";
import { StudioSelect, type StudioSelectOption } from "./StudioSelect";

const PER_PAGE = 100;
// A list beyond this size is no help. The element picker with its search is.
const MAX_ENTRIES = 500;

/** The text editors know an object by: its title or name, else the key. */
export function objectTitle(row: Pick<ObjectGridRow, "key" | "data">): string {
  for (const field of ["title", "name"]) {
    const value = row.data?.[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return row.key;
}

/** All objects of the classes the user may see, null when there are too many. */
export async function objectsOfClasses(classes: string[]): Promise<ObjectGridRow[] | null> {
  const rows = new Map<number, ObjectGridRow>();
  for (const name of classes) {
    for (let page = 1; ; page++) {
      const result = await objectGrid({ class: name, page, per_page: PER_PAGE });
      if (rows.size + result.total - (page - 1) * PER_PAGE > MAX_ENTRIES) return null;
      result.items.forEach((row) => rows.set(row.id, row));
      if (page >= result.pages) break;
    }
  }
  return [...rows.values()];
}

/** Searchable list of the objects of some classes. Shows the fallback (the
 *  element picker) when the list cannot be loaded or is too long. */
export function ObjectSelect({ classes, value, onChange, ariaLabel, disabled, fallback }: {
  classes: string[];
  value: number | null;
  onChange: (id: number | null) => void;
  ariaLabel: string;
  disabled?: boolean;
  fallback: ReactNode;
}) {
  const t = useT();
  const [rows, setRows] = useState<ObjectGridRow[] | null | undefined>(undefined);
  const wanted = classes.join("\n");

  useEffect(() => {
    let current = true;
    objectsOfClasses(wanted.split("\n"))
      .then((found) => { if (current) setRows(found); })
      .catch(() => { if (current) setRows(null); });
    return () => { current = false; };
  }, [wanted]);

  if (rows === null) return <>{fallback}</>;
  const options: StudioSelectOption[] = (rows ?? [])
    .map((row) => ({
      value: String(row.id),
      label: row.published ? objectTitle(row) : `${objectTitle(row)} ${t("selector.unpublished")}`,
      description: row.path,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (rows && value && !options.some((option) => option.value === String(value))) {
    options.unshift({ value: String(value), label: `#${value} ${t("bricks.unavailable")}`, disabled: true });
  }
  return (
    <StudioSelect
      ariaLabel={ariaLabel}
      searchable
      disabled={disabled || rows === undefined}
      value={rows && value ? String(value) : ""}
      options={[{ value: "", label: rows === undefined ? t("login.loading") : t("bricks.no_selection") }, ...options]}
      onChange={(id) => onChange(id ? Number(id) : null)}
    />
  );
}
