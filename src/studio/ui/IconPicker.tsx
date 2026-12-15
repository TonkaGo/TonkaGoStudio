// IconPicker: choose a display icon (material symbol name) for
// a class, ReferenceCMS-style. The choices are the symbol names
// already present in the bundled icon subset (every name here
// is in use across the studio), so previews always render.
import { useEffect, useRef, useState } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";

export const ICON_CHOICES = [
  "account_tree", "add", "arrow_downward", "arrow_upward", "category", "check",
  "chevron_right", "close", "content_copy", "content_cut", "content_paste",
  "delete", "description", "download", "edit", "expand_less", "expand_more",
  "extension", "folder", "folder_open", "history", "home", "image",
  "keyboard_arrow_left", "keyboard_arrow_right", "language", "link", "lock",
  "mail", "more_vert", "movie", "notes", "open_in_new", "publish", "push_pin",
  "refresh", "schedule", "search", "sell", "send", "settings", "translate",
  "tune", "undo", "upload", "visibility",
] as const;

export function IconPicker({
  value,
  onChange,
  disabled,
}: {
  value?: string;
  onChange: (icon: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = value ?? "";
  const filtered = ICON_CHOICES.filter((name) => name.includes(query.trim().toLowerCase()));

  return (
    <div ref={rootRef} className="icon-picker">
      <button
        type="button"
        className="icon-picker-preview"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={current || "category"} aria-hidden />
        <span>{current || t("classes.icon_none")}</span>
        <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>
      {open && (
        <div className="icon-picker-popover" role="menu">
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="icon-picker-grid">
            {filtered.map((name) => (
              <button
                key={name}
                type="button"
                title={name}
                className={name === current ? "active" : ""}
                onClick={() => {
                  onChange(name);
                  setOpen(false);
                }}
              >
                <Icon name={name} aria-hidden />
              </button>
            ))}
          </div>
          {current && (
            <button
              type="button"
              className="icon-picker-clear"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              <Icon name="close" aria-hidden /> {t("classes.icon_none")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
