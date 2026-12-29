// Shared popover behaviour for the combobox-style pickers
// (LanguagePicker, CountryPicker): the search input lives inside
// the field itself; typing filters the list that pops up below it.
// Owns open state, outside-click/Escape closing and the roving
// active index (arrow keys + Enter), so both pickers behave alike.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export interface PickerPopover {
  open: boolean;
  setOpen: (open: boolean) => void;
  /**
   * True when the list opens upward because the field sits near the
   * bottom of the viewport (no room below). Flip back to downward
   * as soon as space allows; see updatePlacement.
   */
  opensUp: boolean;
  /** Roving highlighted option index (-1 = none). */
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  // RefObject<HTMLDivElement> is the React 18 shape: .current is
  // null until mounted; React 19 nullability would not assign.
  rootRef: React.RefObject<HTMLDivElement>;
  /** Props for the search input inside the field. */
  inputProps: {
    role: "combobox";
    "aria-expanded": boolean;
    "aria-controls": string;
    "aria-activedescendant": string | undefined;
    autoComplete: "off";
    onFocus: () => void;
    onClick: () => void;
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  };
  /** Stable listbox id for aria-controls. */
  listboxId: string;
  optionId: (index: number) => string;
  close: () => void;
}

/** Preferred popover height in px (list max-height + chrome). */
export const PICKER_POPOVER_HEIGHT = 380;
/** Viewport margin kept around the flipped popover. */
export const PICKER_VIEWPORT_MARGIN = 8;

/**
 * Decide whether the popover must open upward. Pure geometry so it
 * stays unit-testable without a DOM: open up when the space below
 * the field cannot fit the popover (capped at what is actually
 * available above) but the space above can fit more of it.
 */
export function pickerOpensUp(
  fieldRect: { top: number; bottom: number },
  viewportHeight: number,
  popoverHeight: number = PICKER_POPOVER_HEIGHT,
  margin: number = PICKER_VIEWPORT_MARGIN,
): boolean {
  const spaceBelow = viewportHeight - margin - fieldRect.bottom;
  const spaceAbove = fieldRect.top - margin;
  if (spaceBelow >= popoverHeight) {
    return false;
  }
  return spaceAbove > spaceBelow;
}

export function usePickerPopover(optionCount: number): PickerPopover {
  const [open, setOpenState] = useState(false);
  const [opensUp, setOpensUp] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const listboxId = `picker-listbox-${baseId}`;

  const updatePlacement = useCallback(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const rect = root.getBoundingClientRect();
    setOpensUp(pickerOpensUp(
      { top: rect.top, bottom: rect.bottom },
      window.innerHeight,
    ));
  }, []);

  const close = useCallback(() => {
    setOpenState(false);
    setActiveIndex(-1);
  }, []);

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    if (!next) {
      setActiveIndex(-1);
    }
  }, []);

  // Before paint, so the list never shows below the viewport first.
  useLayoutEffect(() => {
    if (open) updatePlacement();
  }, [open, updatePlacement]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    // The field may scroll (container or window) while the list is
    // open; re-evaluate so the list flips back down as soon as space
    // allows and never gets cut off at the viewport bottom. Capture
    // phase catches scrolls of any ancestor scroll container.
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [open, close, updatePlacement]);

  // Keep the highlight inside the filtered list as the query changes.
  useEffect(() => {
    if (activeIndex >= optionCount) {
      setActiveIndex(optionCount > 0 ? optionCount - 1 : -1);
    }
  }, [optionCount, activeIndex]);

  const inputProps: PickerPopover["inputProps"] = {
    role: "combobox",
    "aria-expanded": open,
    "aria-controls": listboxId,
    "aria-activedescendant": activeIndex >= 0 ? `picker-option-${baseId}-${activeIndex}` : undefined,
    autoComplete: "off",
    onFocus: () => setOpenState(true),
    // The field keeps the focus after a choice, a click opens it again.
    onClick: () => setOpenState(true),
    onChange: () => {
      setOpenState(true);
      setActiveIndex(optionCount > 0 ? 0 : -1);
    },
    onKeyDown: (event) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setOpenState(true);
        setActiveIndex((index) => (optionCount === 0 ? -1 : Math.min(index + 1, optionCount - 1)));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
      }
    },
  };

  return {
    open,
    setOpen,
    opensUp,
    activeIndex,
    setActiveIndex,
    rootRef,
    inputProps,
    listboxId,
    optionId: (index) => `picker-option-${baseId}-${index}`,
    close,
  };
}
