import { useMemo, useState } from "react";

import { useT } from "../../i18n";
import { StudioCheckbox } from "../../ui/StudioFormElements";
import { compareValues, type DiffPart, type VersionValue } from "./versionDiff";

function DiffText({ parts, side }: { parts: DiffPart[]; side: "removed" | "added" }) {
  const shown = parts.filter((part) => part.kind === "same" || part.kind === side);
  if (!shown.some((part) => part.text !== "")) return <>—</>;
  return (
    <>
      {shown.map((part, index) =>
        part.kind === "same" ? <span key={index}>{part.text}</span>
          : side === "removed" ? <del key={index}>{part.text}</del>
          : <ins key={index}>{part.text}</ins>)}
    </>
  );
}

// VersionCompareTable shows two states with the changed words marked.
export function VersionCompareTable({ before, after, beforeLabel, afterLabel }: {
  before: VersionValue[];
  after: VersionValue[];
  beforeLabel: string;
  afterLabel: string;
}) {
  const t = useT();
  const [onlyChanges, setOnlyChanges] = useState(true);
  const rows = useMemo(() => compareValues(before, after), [before, after]);
  const changes = rows.filter((row) => row.changed).length;
  const shown = onlyChanges ? rows.filter((row) => row.changed) : rows;
  return (
    <div className="version-compare">
      <div className="version-compare-bar">
        <strong role="status">{changes === 0 ? t("versions.no_changes") : t("versions.changes_count", { count: changes })}</strong>
        <label>
          <StudioCheckbox checked={onlyChanges} onChange={(event) => setOnlyChanges(event.target.checked)} />
          {t("versions.only_changes")}
        </label>
      </div>
      {shown.length > 0 && (
        <table className="version-fields-table version-compare-table">
          <thead>
            <tr>
              <th>{t("versions.field")}</th>
              <th>{beforeLabel}</th>
              <th>{afterLabel}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.key} className={row.changed ? "is-changed" : undefined}>
                <th scope="row">{row.label}</th>
                <td><DiffText parts={row.parts} side="removed" /></td>
                <td>
                  <DiffText parts={row.parts} side="added" />
                  {row.hiddenChange && <p className="hint">{t("versions.formatting_only")}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
