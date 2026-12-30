// Selection of an element for a field in the preview. The picker stays open
// until the element was loaded and fits; a late answer of an earlier choice is
// ignored.
import { useRef, useState } from "react";

import { ElementSelector, type ElementSelectorKind, type ElementSelectorProps } from "../../ui/ElementSelector";

interface Pending<T> {
  onPick: (value: T) => void;
}

export interface ElementSelection<T> {
  open: boolean;
  error: string | null;
  start: (onPick: (value: T) => void) => void;
  close: () => void;
  choose: (kind: ElementSelectorKind, id: number) => Promise<void>;
}

// load returns the value for the field and throws when the element does not fit.
export function useElementSelection<T>(
  load: (kind: ElementSelectorKind, id: number) => Promise<T>,
  failedText: () => string,
): ElementSelection<T> {
  const [pending, setPending] = useState<Pending<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Handlers in the iframe outlive a render, so the choice compares with the ref.
  const current = useRef<Pending<T> | null>(null);

  const start = (onPick: (value: T) => void) => {
    const next = { onPick };
    current.current = next;
    setError(null);
    setPending(next);
  };
  const close = () => {
    current.current = null;
    setPending(null);
    setError(null);
  };
  const choose = async (kind: ElementSelectorKind, id: number) => {
    const selection = current.current;
    if (!selection) return;
    try {
      const value = await load(kind, id);
      if (current.current !== selection) return;
      selection.onPick(value);
      close();
    } catch (err) {
      if (current.current !== selection) return;
      setError(err instanceof Error ? err.message : failedText());
    }
  };
  return { open: pending !== null, error, start, close, choose };
}

export function ElementSelectionDialog<T>({ selection, ...props }: {
  selection: ElementSelection<T>;
} & Pick<ElementSelectorProps, "title" | "kinds" | "filters">) {
  return (
    <ElementSelector
      {...props}
      open={selection.open}
      selectionError={selection.error}
      closeOnPick={false}
      onClose={selection.close}
      onPick={(kind, id) => { void selection.choose(kind, id); }}
    />
  );
}
