import type { Language } from "../../api/languages";

interface Props {
  value: string;
  languages: Language[];
  loading: boolean;
  error: string | null;
  onChange: (value: string) => void;
  onRetry: () => void;
}

export function DocumentLanguageSelect({ value, languages, loading, error, onChange, onRetry }: Props) {
  return (
    <>
      <label>
        Sprache
        <select value={value} disabled={loading || error !== null} onChange={(event) => onChange(event.target.value)}>
          {!languages.some((language) => language.code === value) && (
            <option value={value}>{value || "—"} (nicht installiert)</option>
          )}
          {languages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.name} ({language.code}){language.active ? "" : " – inaktiv"}
            </option>
          ))}
        </select>
      </label>
      {loading && <p className="hint">Sprachen werden geladen …</p>}
      {error !== null && (
        <p role="alert">
          Sprachen konnten nicht geladen werden: {error}{" "}
          <button type="button" onClick={onRetry}>Erneut versuchen</button>
        </p>
      )}
    </>
  );
}
