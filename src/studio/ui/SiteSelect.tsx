import { useT } from "../i18n";
import { StudioSelect, type StudioSelectOption } from "./StudioSelect";
import type { DocumentSite } from "../../api/documents";

// SiteSelect: the one site picker of the studio (combobox over the
// configured sites) — used wherever a site is picked (redirect
// source/target today, site-scoped settings later). An empty slot
// ("–", value null) is offered by default; hide it with
// allowEmpty={false}.

export interface SiteSelectProps {
  sites: DocumentSite[];
  value: number | null;
  onChange: (siteId: number | null) => void;
  allowEmpty?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
}

export function SiteSelect({ sites, value, onChange, allowEmpty = true, disabled, ariaLabel, id }: SiteSelectProps) {
  const t = useT();
  const options: StudioSelectOption[] = [];
  if (allowEmpty) {
    options.push({ value: "", label: "–" });
  }
  for (const site of sites) {
    options.push({ value: String(site.id), label: site.name || site.key });
  }
  return (
    <StudioSelect
      id={id}
      value={value === null ? "" : String(value)}
      onChange={(next) => onChange(next === "" ? null : Number(next))}
      options={options}
      disabled={disabled}
      ariaLabel={ariaLabel ?? t("redirects.source_site")}
    />
  );
}
