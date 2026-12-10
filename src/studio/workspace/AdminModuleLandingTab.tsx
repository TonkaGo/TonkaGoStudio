import { useT } from "../i18n";
interface Props {
  title: string;
  description: string;
}

export function AdminModuleLandingTab({ title, description }: Props) {
  const t = useT();
  return (
    <div className="admin-module-landing">
      <h2>{title}</h2>
      <p>{description}</p>
      <p>{t("plugins.landing_hint")}</p>
    </div>
  );
}
