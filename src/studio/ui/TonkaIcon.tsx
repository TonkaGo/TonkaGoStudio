import type { HTMLAttributes } from "react";
import { getTonkaIcon } from "./tonka-icons";

export interface TonkaIconProps extends HTMLAttributes<HTMLSpanElement> {
  name: string;
  size?: number;
  ariaLabel?: string;
}

export function TonkaIcon({
  name,
  className = "",
  size = 18,
  ariaLabel,
  style,
  ...rest
}: TonkaIconProps) {
  return (
    <span
      {...rest}
      className={`material-symbol ${className}`.trim()}
      style={{ ...style, fontSize: size }}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={!ariaLabel}
    >
      {getTonkaIcon(name)}
    </span>
  );
}
