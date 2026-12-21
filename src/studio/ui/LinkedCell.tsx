import { useT } from "../i18n";

export function LinkedCell({ linked }: { linked?: boolean | null }) {
  const t = useT();
  if (linked == null) return <>—</>;
  return (
    <span className={linked ? "studio-pill is-success" : "studio-pill"} title={t("grid.linked_hint")}>
      {t(linked ? "grid.linked_yes" : "grid.linked_no")}
    </span>
  );
}
