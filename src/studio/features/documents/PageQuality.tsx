import { useState } from "react";
import { useT } from "../../i18n";
import { FooterStatus } from "../../shared/FooterStatus";
import { Icon } from "../../ui/Icon";

export const seoLimits = { seo_title: 60, seo_description: 160 } as const;

interface QualitySettings {
  seo_title: string;
  seo_description: string;
  nav_hidden: boolean;
  nav_name: string;
}

export function pageQuality(settings: QualitySettings) {
  const checks = (["seo_title", "seo_description", "nav_name"] as const)
    .filter(field => field !== "nav_name" || !settings.nav_hidden)
    .map(field => {
      const value = settings[field];
      const limit = field === "nav_name" ? undefined : seoLimits[field];
      const missing = !value.trim();
      const over = limit !== undefined && value.length > limit;
      return { field, missing, over, ok: !missing && !over, limit };
    });
  const passed = checks.filter(check => check.ok).length;
  return { checks, passed, percent: Math.round(100 * passed / checks.length) };
}

export function PageQuality({ settings, children }: { settings: QualitySettings; children?: (onIssues: (count: number) => void) => React.ReactNode }) {
  const t = useT();
  const [issues, setIssues] = useState(0);
  const { checks, percent, passed } = pageQuality(settings);
  const label = t("documents.page_quality");
  return (
    <FooterStatus label={label} status={percent + "%" + (issues ? " · " + t("quality.invalid") + " " + issues : "")} complete={percent === 100 && !issues} preview>
      <header><b>{t("quality.metadata")} · {passed}/{checks.length}</b><span className="studio-pill">{percent} %</span></header>
      <progress aria-label={label} max={100} value={percent} />
      {checks.map(check => (
        <p key={check.field} className="quality-check">
          <Icon name={check.ok ? "check_circle" : "error"} aria-hidden />
          <span>{t("documents." + check.field)}
            {check.missing && " – " + t("objects.completeness_missing")}
            {check.over && " – " + settings[check.field].length + " / " + check.limit}
          </span>
        </p>
      ))}
      {children?.(setIssues)}
    </FooterStatus>
  );
}
