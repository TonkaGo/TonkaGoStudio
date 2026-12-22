import { useT } from "../../i18n";
import type { AssetDuplicate } from "../../../api/assets";
import { Icon } from "../../ui/Icon";
import { useOpenTab } from "../../workspace/tabRoutes";

// The server announces and filters with the same number of days.
export const LICENSE_LEAD_DAYS = 30;

const dayText = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// licenseState rates the last valid day (YYYY-MM-DD) of a licence.
export function licenseState(until: unknown, now = new Date()): "" | "valid" | "soon" | "expired" {
  if (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return "";
  if (until < dayText(now)) return "expired";
  const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + LICENSE_LEAD_DAYS);
  return until <= dayText(limit) ? "soon" : "valid";
}

export function LicensePill({ until }: { until: unknown }) {
  const t = useT();
  const state = licenseState(until);
  if (!state) return null;
  const label = { valid: "assets.license_valid", soon: "assets.license_soon", expired: "assets.license_expired" } as const;
  const tone = { valid: " is-success", soon: " is-warning", expired: " is-danger" }[state];
  return <span className={`studio-pill${tone}`} title={t(label[state])}>{String(until)}</span>;
}

// AssetNotices points out the end of the licence and identical files.
export function AssetNotices({ until, duplicates }: { until: unknown; duplicates: AssetDuplicate[] }) {
  const t = useT();
  const openTab = useOpenTab();
  const state = licenseState(until);
  if (duplicates.length === 0 && state !== "soon" && state !== "expired") return null;
  return (
    <div className="asset-notices" role="status">
      {(state === "soon" || state === "expired") && (
        <p className={`asset-notice is-${state}`}>
          <Icon name="event_busy" aria-hidden />
          <span>{t(state === "expired" ? "assets.license_expired_on" : "assets.license_ends_on", { date: String(until) })}</span>
        </p>
      )}
      {duplicates.length > 0 && (
        <p className="asset-notice">
          <Icon name="file_copy" aria-hidden />
          <span>
            {t("assets.duplicates_found")}{" "}
            {duplicates.map((duplicate, index) => (
              <span key={duplicate.id}>
                {index > 0 && ", "}
                <button type="button" className="link-button" onClick={() => openTab({ kind: "asset", title: duplicate.path.split("/").pop() ?? duplicate.path, ref: duplicate.id })}>
                  {duplicate.path}
                </button>
              </span>
            ))}
          </span>
        </p>
      )}
    </div>
  );
}
