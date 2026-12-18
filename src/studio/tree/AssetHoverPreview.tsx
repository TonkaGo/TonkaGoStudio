// Hover preview for image assets in the asset tree: after a short
// delay a small card with the thumbnail appears next to the mouse
// pointer and follows it, so the right image is picked before it is
// opened or dragged. Mouse only (no touch/pen), never while a button
// is held, and gone on click, drag, right-click or scroll.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { Asset } from "../../api/assets";

const SHOW_DELAY_MS = 350;
const POINTER_OFFSET = 16;
const VIEWPORT_MARGIN = 8;
// Fallback card size until the card is measured (matches the SCSS).
const FALLBACK_WIDTH = 232;
const FALLBACK_HEIGHT = 260;

export interface AssetHoverPreviewHandlers {
  onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
}

export function useAssetHoverPreview(asset: Asset): {
  handlers: AssetHoverPreviewHandlers;
  hide: () => void;
  preview: ReactNode;
} {
  const enabled = asset.type === "image";
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const timer = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const suppressed = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const card = cardRef.current;
    if (!card) return;
    const width = card.offsetWidth || FALLBACK_WIDTH;
    const height = card.offsetHeight || FALLBACK_HEIGHT;
    const { x, y } = pointer.current;
    let left = x + POINTER_OFFSET;
    if (left + width > window.innerWidth - VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, x - POINTER_OFFSET - width);
    }
    let top = y + POINTER_OFFSET;
    if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, window.innerHeight - VIEWPORT_MARGIN - height);
    }
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }, []);

  const cancelTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    cancelTimer();
    setVisible(false);
  }, [cancelTimer]);

  useEffect(() => cancelTimer, [cancelTimer]);

  // A new asset (or a replaced file) gets a fresh load attempt.
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [asset.id, asset.checksum]);

  // Scrolling moves the rows under a resting pointer: drop the card.
  useEffect(() => {
    if (!visible) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, [visible, hide]);

  // Position before paint once the card exists, and again when the
  // image has loaded and the card got its real height.
  useLayoutEffect(() => {
    if (visible) place();
  }, [visible, loaded, place]);

  const track = (event: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || failed || suppressed.current || event.pointerType !== "mouse" || event.buttons !== 0) {
      if (event.buttons !== 0) hide();
      return;
    }
    pointer.current = { x: event.clientX, y: event.clientY };
    if (visible) {
      place();
      return;
    }
    if (timer.current === null) {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setVisible(true);
      }, SHOW_DELAY_MS);
    }
  };

  const handlers: AssetHoverPreviewHandlers = {
    onPointerEnter: track,
    onPointerMove: track,
    onPointerLeave: () => {
      suppressed.current = false;
      hide();
    },
    // After a click (open) or a drag the card stays away until the
    // pointer has left the row once.
    onPointerDown: () => {
      suppressed.current = true;
      hide();
    },
  };

  const size = asset.width && asset.height ? `${asset.width} × ${asset.height} px` : "";
  const preview = enabled && visible && !failed
    ? createPortal(
        <div ref={cardRef} className={`asset-hover-preview ${loaded ? "is-loaded" : ""}`} aria-hidden="true">
          <div className="asset-hover-preview__media">
            <img
              src={`/admin/api/v1/assets/${asset.id}/thumb/thumb?v=${encodeURIComponent(asset.checksum.slice(0, 12))}`}
              alt=""
              draggable={false}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          </div>
          <div className="asset-hover-preview__meta">
            <span className="asset-hover-preview__name">{asset.filename}</span>
            {size && <span className="asset-hover-preview__size">{size}</span>}
          </div>
        </div>,
        document.body,
      )
    : null;

  return { handlers, hide, preview };
}
