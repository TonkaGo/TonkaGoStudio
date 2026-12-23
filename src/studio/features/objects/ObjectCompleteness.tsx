import type { LanguageCompleteness } from "../../../api/types";
import { useT } from "../../i18n";
import { FooterStatus } from "../../shared/FooterStatus";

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
  const complete = entries.every(entry => entry.percent === 100);
  const label = t("objects.completeness");
  const status = entries.map(entry => `${entry.language.toUpperCase() || t("common.all")} ${entry.percent}%`).join(", ");
  return (
    <FooterStatus label={label} status={status} complete={complete}>
      <p className="hint">{t("objects.completeness_hint")}</p>
      {entries.map(entry => (
        <section key={entry.language}>
          <header>
            <b>{entry.language.toUpperCase() || t("common.all")}</b>
            <small>{entry.filled}/{entry.total}</small>
            <CompletenessPill percent={entry.percent} />
          </header>
          <progress aria-label={entry.language || t("common.all")} max={100} value={entry.percent} />
          {entry.missing.length > 0 && <p>{t("objects.completeness_missing")}: {entry.missing.map(labelOf).join(", ")}</p>}
          {entry.invalid.length > 0 && <p>{t("objects.completeness_invalid")}: {entry.invalid.map(labelOf).join(", ")}</p>}
        </section>
      ))}
    </FooterStatus>
  );
}
