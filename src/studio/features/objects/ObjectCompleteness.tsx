import type { LanguageCompleteness } from "../../../api/types";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";

// completenessOf picks the percent to show for one language; without a
// matching language the lowest value counts.
export function completenessOf(values: Record<string, number> | null | undefined, language: string): number | null {
  if (!values) return null;
  const all = Object.values(values);
  return values[language] ?? values[""] ?? (all.length > 0 ? Math.min(...all) : null);
}

export function CompletenessPill({ percent, title }: { percent: number; title?: string }) {
  return <span className={`studio-pill${percent === 100 ? " is-success" : ""}`} title={title}>{percent} %</span>;
}

// ObjectCompleteness shows the saved state per language and, opened, the
// fields that are empty or break a rule.
export function ObjectCompleteness({ entries, labelOf }: {
  entries: LanguageCompleteness[];
  labelOf: (field: string) => string;
}) {
  const t = useT();
  if (entries.length === 0) return null;
  return (
    <details className="object-completeness">
      <summary>
        <Icon name="chevron_right" aria-hidden />
        <span>{t("objects.completeness")}</span>
        {entries.map((entry) => (
          <span key={entry.language} className="object-completeness-language">
            {entry.language.toUpperCase()} <CompletenessPill percent={entry.percent} />
          </span>
        ))}
      </summary>
      <p className="hint">{t("objects.completeness_hint")}</p>
      {entries.map((entry) => (
        <dl key={entry.language}>
          <dt>{entry.language ? entry.language.toUpperCase() : t("common.all")} · {entry.filled}/{entry.total}</dt>
          {entry.missing.length > 0 && <dd>{t("objects.completeness_missing")}: {entry.missing.map(labelOf).join(", ")}</dd>}
          {entry.invalid.length > 0 && <dd>{t("objects.completeness_invalid")}: {entry.invalid.map(labelOf).join(", ")}</dd>}
          {entry.percent === 100 && <dd>{t("objects.completeness_done")}</dd>}
        </dl>
      ))}
    </details>
  );
}
