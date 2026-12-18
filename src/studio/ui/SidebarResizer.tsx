// SidebarResizer: the drag handle on the left edge of every settings
// sidebar. Drag with mouse/touch/pen, arrow keys when focused,
// double-click (or Home) resets to the default width.
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { useT } from "../i18n";
import { SIDEBAR_DEFAULT, SIDEBAR_MIN, clampSidebarWidth, showSidebarWidth, sidebarMax, storeSidebarWidth, storedSidebarWidth } from "./sidebarWidth";

const STEP = 24;

export function SidebarResizer() {
  const t = useT();
  const [width, setWidth] = useState(storedSidebarWidth);
  const drag = useRef<{ x: number; from: number; width: number } | null>(null);

  useEffect(() => {
    showSidebarWidth(storedSidebarWidth());
    return () => document.body.classList.remove("is-resizing-sidebar");
  }, []);

  const save = (next: number) => {
    const clamped = clampSidebarWidth(next);
    setWidth(clamped);
    storeSidebarWidth(clamped);
  };

  const finish = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { width: last } = drag.current;
    drag.current = null;
    document.body.classList.remove("is-resizing-sidebar");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    save(last);
  };

  return (
    <div
      className="settings-sidebar-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={t("common.sidebar_resize")}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={sidebarMax()}
      aria-valuenow={width}
      title={t("common.sidebar_resize")}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        // Another sidebar may have changed the width meanwhile: start
        // from what is on screen.
        const from = event.currentTarget.parentElement?.getBoundingClientRect().width ?? width;
        drag.current = { x: event.clientX, from, width: from };
        document.body.classList.add("is-resizing-sidebar");
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        drag.current.width = clampSidebarWidth(drag.current.from + drag.current.x - event.clientX);
        showSidebarWidth(drag.current.width);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => save(SIDEBAR_DEFAULT)}
      onKeyDown={(event) => {
        const current = storedSidebarWidth();
        const next = event.key === "ArrowLeft" ? current + STEP
          : event.key === "ArrowRight" ? current - STEP
          : event.key === "Home" ? SIDEBAR_DEFAULT
          : null;
        if (next === null) return;
        event.preventDefault();
        save(next);
      }}
    />
  );
}
