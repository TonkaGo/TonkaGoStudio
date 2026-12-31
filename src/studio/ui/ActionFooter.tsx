import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Below this width the footer drops the path, shortens the language button
// and moves saving into the publish menu. Bundle pages follow the same value
// with a media rule (_action-footer.scss).
const COMPACT_BELOW = 760;

const CompactFooter = createContext(false);

/** True while the footer around the component has little room. */
export const useCompactFooter = () => useContext(CompactFooter);

export function ActionFooter({ label, info, children }: {
  label: string;
  info: ReactNode;
  children: ReactNode;
}) {
  const footer = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);

  // The width depends on the element tree and not only on the window. A hidden
  // tab has no width and keeps its last state.
  useLayoutEffect(() => {
    const element = footer.current!;
    const measure = () => {
      if (element.offsetWidth > 0) setCompact(element.offsetWidth < COMPACT_BELOW);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <CompactFooter.Provider value={compact}>
      <footer ref={footer} className={`studio-action-footer${compact ? " is-compact" : ""}`} aria-label={label}>
        <div className="studio-action-info">{info}</div>
        <div className="studio-toolbar-actions">{children}</div>
      </footer>
    </CompactFooter.Provider>
  );
}
