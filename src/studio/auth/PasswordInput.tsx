// Password input with a show/hide toggle (eye icon at the end of
// the field). Revealing is temporary: the value re-hides after
// AUTO_HIDE_MS, when focus leaves the field, or when the enclosing
// form submits. The toggle is type=button so it never submits.
import { useEffect, useId, useRef, useState } from "react";

import { useT } from "../i18n";
import { Icon } from "../ui/Icon";

const AUTO_HIDE_MS = 10_000;

interface PasswordInputProps {
  value?: string;
  onChange?: (value: string) => void;
  name?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
}

export function PasswordInput({ value, onChange, name, autoComplete, required, disabled }: PasswordInputProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const inputID = useId();
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = () => setVisible(false);

  // Auto-hide after the reveal window; any interaction that shows the
  // password again restarts the timer.
  useEffect(() => {
    if (!visible) return;
    hideTimer.current = setTimeout(hide, AUTO_HIDE_MS);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = null;
    };
  }, [visible]);

  // Re-hide when the enclosing form is submitted (login/change).
  useEffect(() => {
    if (!visible) return;
    const root = document.getElementById(inputID)?.closest("form");
    if (!root) return;
    root.addEventListener("submit", hide);
    return () => root.removeEventListener("submit", hide);
  }, [visible, inputID]);

  const toggle = () => setVisible((current) => !current);

  return (
    <span
      className="password-input"
      onBlur={(event) => {
        // Re-hide as soon as focus leaves the whole widget (input or
        // eye button) — clicking into any other field included.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          hide();
        }
      }}
    >
      <input
        id={inputID}
        type={visible ? "text" : "password"}
        name={name}
        value={value}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <button
        type="button"
        className="password-input-toggle"
        aria-label={t(visible ? "profile.password_hide" : "profile.password_show")}
        aria-pressed={visible}
        disabled={disabled}
        onClick={toggle}
      >
        <Icon name={visible ? "visibility_off" : "visibility"} aria-hidden />
      </button>
    </span>
  );
}
