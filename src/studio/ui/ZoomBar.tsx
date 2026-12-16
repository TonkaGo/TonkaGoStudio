import { Icon } from "./Icon";

// ZoomBar: the editor-style zoom control (− 100% +) under large
// previews — image/video/pdf viewers. Controlled: the parent keeps
// the percent state; step buttons go in percent steps, the label is
// click-to-reset (back to 100%).

export interface ZoomBarProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Accessible label (translated by the caller). */
  ariaLabel?: string;
}

export function ZoomBar({ value, onChange, min = 25, max = 400, step = 25, ariaLabel }: ZoomBarProps) {
  const clamp = (next: number) => Math.max(min, Math.min(max, next));
  return (
    <div className="zoom-bar" role="group" aria-label={ariaLabel}>
      <button
        type="button"
        aria-label={ariaLabel ? `${ariaLabel} −` : "−"}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
      >
        <Icon name="remove" aria-hidden />
      </button>
      <button
        type="button"
        className="zoom-bar-value"
        title={`${value}%`}
        onClick={() => onChange(100)}
      >
        {value}%
      </button>
      <button
        type="button"
        aria-label={ariaLabel ? `${ariaLabel} +` : "+"}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
      >
        <Icon name="add" aria-hidden />
      </button>
    </div>
  );
}
