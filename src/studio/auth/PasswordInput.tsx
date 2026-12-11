// Password input with a show/hide toggle (eye icon at the end of
// the field). The toggle is type=button so it never submits the
// surrounding form; the value itself is unchanged.
import { useId, useState } from "react";

import { useT } from "../i18n";
import { Icon } from "../ui/Icon";

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  name?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
}

export function PasswordInput({ value, onChange, name, autoComplete, required, disabled }: PasswordInputProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const inputID = useId();
  return (
    <span className="password-input">
      <input
        id={inputID}
        type={visible ? "text" : "password"}
        name={name}
        value={value}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="password-input-toggle"
        aria-label={t(visible ? "profile.password_hide" : "profile.password_show")}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon name={visible ? "visibility_off" : "visibility"} aria-hidden />
      </button>
    </span>
  );
}
