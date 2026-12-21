import { forwardRef, type TextareaHTMLAttributes } from "react";
import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";
import { Icon } from "./Icon";

// StudioInput / StudioCheckbox / StudioSwitch: the global form
// primitives of the studio. They are intentionally thin — every
// native attribute (name, required, disabled, min/max, step, …)
// passes through unchanged, so migrating a field loses nothing.
// Visual consistency comes from the shared classes in _forms.scss
// (fields already styled globally); the switch adds the editor
// toggle look used by the schedule "Nur aktive" control.

export const StudioInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function StudioInput(props, ref) {
    return <input {...props} ref={ref} />;
  },
);

export const StudioTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function StudioTextarea(props, ref) {
    return <textarea {...props} ref={ref} />;
  },
);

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
          disabled={props.disabled || props.readOnly}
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

export const StudioCheckbox = forwardRef<HTMLInputElement, StudioCheckboxProps>(
  function StudioCheckbox(props, ref) {
    return <input {...props} type="checkbox" ref={ref} />;
  },
);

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
      <StudioCheckbox
        role="switch"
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
  className,
  hint,
  required,
  error,
  errorId,
  children,
}: {
  label: string;
  className?: string;
  hint?: ReactNode;
  required?: boolean;
  error?: ReactNode;
  errorId?: string;
  children: ReactNode;
}) {
  return (
    <label className={className ? `studio-field ${className}` : "studio-field"}>
      <span className="studio-field-label">{label}{required && <span aria-hidden="true" className="required"> *</span>}</span>
      {children}
      {error && <span id={errorId} role="alert" className="studio-field-error">{error}</span>}
      {hint && <span className="studio-field-hint">{hint}</span>}
    </label>
  );
}
