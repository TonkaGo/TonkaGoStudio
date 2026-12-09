interface Props {
  title: string;
  description: string;
}

export function AdminModuleLandingTab({ title, description }: Props) {
  return (
    <div className="admin-module-landing">
      <h2>{title}</h2>
      <p>{description}</p>
      <p>Wähle einen Eintrag in der linken Spalte oder lege dort einen neuen an.</p>
    </div>
  );
}
