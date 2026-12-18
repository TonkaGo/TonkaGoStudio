// SidebarResizer: the drag handle of a side panel. On the left edge of the
// settings sidebars it sits inside the panel; next to the element tree
// (side "right") it follows the panel as its sibling, because the tree
// itself scrolls. Drag with mouse/touch/pen, arrow keys when focused,
// double-click (or Home) resets to the default width.
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { useT } from "../i18n";
import { settingsSidebarWidth, type PanelWidth } from "./sidebarWidth";

const STEP = 24;

interface Props {
  panel?: PanelWidth;
  side?: "left" | "right";
}

export function SidebarResizer({ panel = settingsSidebarWidth, side = "left" }: Props) {
  const t = useT();
  const [width, setWidth] = useState(() => panel.stored());
  const drag = useRef<{ x: number; from: number; width: number } | null>(null);

  useEffect(() => {
    panel.show(panel.stored());
    return () => document.body.classList.remove("is-resizing-sidebar");
  }, [panel]);

  // Moving away from the panel's fixed edge makes it wider.
  const direction = side === "right" ? 1 : -1;

  const save = (next: number) => {
    const clamped = panel.clamp(next);
    setWidth(clamped);
    panel.store(clamped);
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
      className={`settings-sidebar-resizer${side === "right" ? " is-right" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={t("common.sidebar_resize")}
      aria-valuemin={panel.min}
      aria-valuemax={panel.max()}
      aria-valuenow={width}
      title={t("common.sidebar_resize")}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        // Another sidebar may have changed the width meanwhile: start
        // from what is on screen.
        const element = side === "right" ? event.currentTarget.previousElementSibling : event.currentTarget.parentElement;
        const from = element?.getBoundingClientRect().width ?? width;
        drag.current = { x: event.clientX, from, width: from };
        document.body.classList.add("is-resizing-sidebar");
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        drag.current.width = panel.clamp(drag.current.from + direction * (event.clientX - drag.current.x));
        panel.show(drag.current.width);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => save(panel.initial)}
      onKeyDown={(event) => {
        const current = panel.stored();
        const next = event.key === "ArrowLeft" ? current - direction * STEP
          : event.key === "ArrowRight" ? current + direction * STEP
          : event.key === "Home" ? panel.initial
          : null;
        if (next === null) return;
        event.preventDefault();
        save(next);
      }}
    />
  );
}
