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

export function PageQuality({ settings }: { settings: QualitySettings }) {
  const t = useT();
  const { checks, percent, passed } = pageQuality(settings);
  const label = t("documents.page_quality");
  return (
    <FooterStatus label={label} status={percent + "%"} complete={percent === 100} preview>
      <header><b>{passed}/{checks.length}</b><span className="studio-pill">{percent} %</span></header>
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
    </FooterStatus>
  );
}
