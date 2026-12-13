import type { InputHTMLAttributes, ReactNode } from "react";

// StudioInput / StudioCheckbox / StudioSwitch: the global form
// primitives of the studio. They are intentionally thin — every
// native attribute (name, required, disabled, min/max, step, …)
// passes through unchanged, so migrating a field loses nothing.
// Visual consistency comes from the shared classes in _forms.scss
// (fields already styled globally); the switch adds the ReferenceCMS
// toggle look used by the schedule "Nur aktive" control.

export function StudioInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}

export interface StudioCheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  type?: "checkbox";
}

export function StudioCheckbox({ type: _type, ...props }: StudioCheckboxProps) {
  return <input type="checkbox" {...props} />;
}

export function StudioSwitch({
  checked,
  onChange,
  disabled,
  ariaLabel,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
}) {
  return (
    <label className={`studio-switch${checked ? " is-on" : ""}`} aria-label={ariaLabel}>
      <input
        type="checkbox"
        id={id}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="studio-switch-track" aria-hidden>
        <span className="studio-switch-thumb" />
      </span>
    </label>
  );
}

export function StudioField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="studio-field">
      <span className="studio-field-label">{label}</span>
      {children}
      {hint && <span className="studio-field-hint">{hint}</span>}
    </label>
  );
}
