import { useEffect, useRef } from "react";
import { useT } from "../i18n";
import { StudioButton } from "./StudioButton";

export interface LoadMoreProps {
  more: boolean;
  loading: boolean;
  // Identifies the last loaded entry. The same position loads only once by
  // itself, so a failing request is not repeated endlessly.
  cursor: string | number | undefined;
  onLoad: () => void;
}

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

// The end of a list that loads the next entries shortly before it comes
// into view. The button stays for the keyboard and after an error.
export function LoadMore({ more, loading, cursor, onLoad }: LoadMoreProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const tried = useRef<LoadMoreProps["cursor"]>(undefined);
  const latest = useRef(onLoad);
  latest.current = onLoad;

  useEffect(() => {
    const node = root.current;
    if (!more || loading || !node) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries[entries.length - 1].isIntersecting) {
        tried.current = undefined;
      } else if (tried.current !== cursor) {
        tried.current = cursor;
        latest.current();
      }
    }, { root: scrollParent(node), rootMargin: "400px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [more, loading, cursor]);

  if (!more) return null;
  return (
    <div ref={root} className="load-more">
      <StudioButton icon="expand_more" busy={loading} onClick={onLoad}>{t("common.load_more")}</StudioButton>
    </div>
  );
}
