import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";
import { Icon } from "./Icon";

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

export interface StudioSearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Show a clear button that empties the field. Default true. */
  clearable?: boolean;
  /** Accessible label for the clear button. */
  clearLabel?: string;
}

/**
 * Global search field: search icon inside the field (left) and
 * an optional clear button (right). Every native input
 * attribute (name, required, disabled, placeholder, autoFocus,
 * onKeyDown, …) passes through unchanged — same contract as
 * StudioInput, so it can replace any search/filter input
 * without losing function.
 */
export function StudioSearchInput({ clearable = true, clearLabel, className = "", value, onChange, ...props }: StudioSearchInputProps) {
  const hasValue = value != null && String(value).length > 0;
  return (
    <span className={`studio-search-input${className ? ` ${className}` : ""}`}>
      <Icon name="search" className="studio-search-icon" aria-hidden />
      <input type="search" value={value} onChange={onChange} {...props} />
      {clearable && hasValue && (
        <button
          type="button"
          className="studio-search-clear"
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => {
            const event = { target: { value: "" }, currentTarget: null } as unknown as ChangeEvent<HTMLInputElement>;
            onChange?.(event);
          }}
        >
          <Icon name="close" aria-hidden />
        </button>
      )}
    </span>
  );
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
