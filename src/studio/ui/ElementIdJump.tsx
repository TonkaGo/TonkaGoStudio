// ReferenceCMS-style element header helpers shared by the document and
// object editors: an ID field that jumps to another element of the
// same kind (Enter/blur), a copy dropdown (ID, full path, deeplink)
// and the locate button that asks the tree to expand and highlight
// the current element. Styling lives in _document-editor.scss
// (.element-id-jump), used by both editor headers.
import { useEffect, useRef, useState } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
import { useToastStore } from "./toastStore";

export interface ElementIdJumpProps {
  /** Current element id; the field shows it and resets to it. */
  elementId: number;
  /** Full path for the copy menu (e.g. /login/ca-token), if known. */
  path?: string;
  /** Jump to a different element id of the same kind. */
  onJump: (id: number) => void;
  /** Ask the tree to expand to and highlight this element. */
  onLocate: () => void;
}

export function isValidJumpID(value: string, currentID: number): number | null {
  const target = Number(value);
  if (!Number.isInteger(target) || target <= 0 || target === currentID) {
    return null;
  }
  return target;
}

export function ElementIdJump({ elementId, path, onJump, onLocate }: ElementIdJumpProps) {
  const t = useT();
  const pushToast = useToastStore((state) => state.push);
  const [jumpID, setJumpID] = useState(String(elementId));
  const [copyOpen, setCopyOpen] = useState(false);
  const copyRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => setJumpID(String(elementId)), [elementId]);

  useEffect(() => {
    if (!copyOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!copyRef.current?.contains(event.target as Node)) {
        setCopyOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCopyOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [copyOpen]);

  const jump = () => {
    const target = isValidJumpID(jumpID, elementId);
    if (target === null) {
      setJumpID(String(elementId));
      return;
    }
    onJump(target);
  };

  const copy = async (value: string) => {
    setCopyOpen(false);
    try {
      await navigator.clipboard.writeText(value);
      pushToast(t("elements.copied_to_clipboard"), "success");
    } catch {
      // Clipboard API unavailable (permissions): focus the ID field
      // so the user can copy manually.
      pushToast(t("elements.copy_failed"), "error");
    }
  };

  // Built lazily: the widget may render in non-browser contexts
  // (tests) where window is unavailable.
  const deeplink = () =>
    typeof window !== "undefined"
      ? `${window.location.origin}/admin/element/${elementId}`
      : `/admin/element/${elementId}`;

  return (
    <span className="element-id-jump">
      <span className="element-id-label">ID:</span>
      <input
        type="text"
        inputMode="numeric"
        value={jumpID}
        aria-label={t("elements.jump_to_id")}
        title={t("elements.jump_to_id")}
        onChange={(event) => setJumpID(event.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            jump();
          }
        }}
        onBlur={() => {
          if (jumpID !== String(elementId)) {
            jump();
          }
        }}
      />
      <span className="element-id-copy" ref={copyRef}>
        <button
          type="button"
          className="element-id-icon-button"
          aria-haspopup="menu"
          aria-expanded={copyOpen}
          aria-label={t("elements.copy_menu")}
          title={t("elements.copy_menu")}
          onClick={() => setCopyOpen((open) => !open)}
        >
          <Icon name="expand_more" aria-hidden />
        </button>
        {copyOpen && (
          <span className="element-id-copy-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => void copy(String(elementId))}>
              {t("elements.copy_id")} <span className="element-id-copy-value">{elementId}</span>
            </button>
            {path && (
              <button type="button" role="menuitem" onClick={() => void copy(path)}>
                {t("elements.copy_path")}
              </button>
            )}
            <button type="button" role="menuitem" onClick={() => void copy(deeplink())}>
              {t("elements.copy_deeplink")}
            </button>
          </span>
        )}
      </span>
      <button
        type="button"
        className="element-id-icon-button"
        aria-label={t("elements.locate_in_tree")}
        title={t("elements.locate_in_tree")}
        onClick={onLocate}
      >
        <Icon name="my_location" aria-hidden />
      </button>
    </span>
  );
}
