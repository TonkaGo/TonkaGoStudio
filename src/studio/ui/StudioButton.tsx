import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { Icon } from "./Icon";

export interface StudioButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "danger" | "danger-solid" | "ghost" | "icon-button";
  icon?: string;
  iconPosition?: "start" | "end";
  busy?: boolean;
  busyLabel?: ReactNode;
}

// Keep the native button, including refs, form attributes and keyboard behavior.
export const StudioButton = forwardRef<HTMLButtonElement, StudioButtonProps>(
  function StudioButton({
    type = "button", variant, icon, iconPosition = "start", busy = false,
    busyLabel, className, disabled, children, ...props
  }, ref) {
    const glyph = busy ? "progress_activity" : icon;
    const symbol = glyph && <Icon name={glyph} aria-hidden />;
    return (
      <button
        ref={ref}
        type={type}
        className={["studio-button", variant, className].filter(Boolean).join(" ")}
        disabled={disabled || busy}
        {...props}
        aria-busy={busy || props["aria-busy"]}
      >
        {iconPosition === "start" && symbol}
        {busy ? busyLabel ?? children : children}
        {iconPosition === "end" && symbol}
      </button>
    );
  },
);
