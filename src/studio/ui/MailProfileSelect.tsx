import { StudioSelect } from "./StudioSelect";

export function MailProfileSelect({ names, value, onChange, label, inherit }: {
  names?: string[]; value: string; onChange: (value: string) => void; label: string; inherit: string;
}) {
  if (!names || names.length < 2) return null;
  return (
    <label className="studio-field">
      <span className="studio-field-label">{label}</span>
      <StudioSelect value={value} onChange={onChange}
        options={[{ value: "", label: inherit }, ...names.map((name) => ({ value: name, label: name }))]} />
    </label>
  );
}
