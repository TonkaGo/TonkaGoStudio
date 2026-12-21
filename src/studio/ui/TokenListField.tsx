// TokenListField: the one shared studio list for ordered reference
// selections (assetlist brick setting, multi-value relation/asset
// object fields). Each entry is a box row with drag handle (HTML5
// drag & drop reordering), up/down buttons, label and a remove
// button at the back; an optional dashed "+ add" button sits below.
import { useT } from "../i18n";
import { useState, type DragEvent } from "react";

import { clearDropMark, reorderIndex, rowPosition, showDrop } from "./dragDrop";
import { Icon } from "./Icon";

export interface TokenListItem {
  key: string;
  label: string;
  title?: string;
  icon?: string;
}

interface TokenListFieldProps {
  items: TokenListItem[];
  onRemove: (index: number) => void;
  onReorder: (from: number, to: number) => void;
  onAdd?: () => void;
  addLabel?: string;
  disabled?: boolean;
  ariaLabel?: string;
  // Caps the entries (single relations pass 1: the add button hides
  // once the cap is reached; replacing still works via the picker).
  maxItems?: number;
}

export function TokenListField({
  items,
  onRemove,
  onReorder,
  onAdd,
  addLabel,
  disabled = false,
  ariaLabel,
  maxItems = Number.POSITIVE_INFINITY,
}: TokenListFieldProps) {
  const t = useT();
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    if (disabled || from === to) return;
    if (from < 0 || to < 0 || from >= items.length || to >= items.length) return;
    onReorder(from, to);
  };

  const onRowDragStart = (event: DragEvent<HTMLDivElement>, index: number) => {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/tonkago-token", String(index));
  };
  const onRowDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (dragIndex === null) return;
    const side = rowPosition(event.currentTarget.getBoundingClientRect(), event.clientY);
    showDrop(event, disabled ? "invalid" : side, "move");
  };
  const onRowDrop = (event: DragEvent<HTMLDivElement>, index: number) => {
    // Foreign drags (elements from the studio trees) belong to the
    // enclosing drop zone of the field.
    if (dragIndex === null) return;
    event.preventDefault();
    // Internal reorder drops must not reach enclosing drop zones
    // (reference fields accept tree drags on the same area).
    event.stopPropagation();
    const after = rowPosition(event.currentTarget.getBoundingClientRect(), event.clientY) === "after";
    move(dragIndex, reorderIndex(dragIndex, index, after));
    setDragIndex(null);
    clearDropMark();
  };
  const onRowDragEnd = () => {
    setDragIndex(null);
    clearDropMark();
  };

  return (
    <div className="token-list" role="list" aria-label={ariaLabel}>
      {items.map((item, index) => (
        <div
          key={item.key}
          role="listitem"
          draggable={!disabled}
          className={`token-row${dragIndex === index ? " token-dragging" : ""}`}
          title={item.title}
          onDragStart={(event) => onRowDragStart(event, index)}
          onDragOver={onRowDragOver}
          onDrop={(event) => onRowDrop(event, index)}
          onDragEnd={onRowDragEnd}
        >
          <span className="token-drag" aria-hidden>
            <Icon name="drag_indicator" aria-hidden />
          </span>
          {item.icon && (
            <span className="token-icon" aria-hidden>
              <Icon name={item.icon} aria-hidden />
            </span>
          )}
          <span className="token-label">{item.label}</span>
          {!disabled && (
            <>
              <button
                type="button"
                className="token-move"
                aria-label={t("documents.relation_move_up")}
                title={t("documents.relation_move_up")}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                <Icon name="arrow_upward" aria-hidden />
              </button>
              <button
                type="button"
                className="token-move"
                aria-label={t("documents.relation_move_down")}
                title={t("documents.relation_move_down")}
                disabled={index === items.length - 1}
                onClick={() => move(index, index + 1)}
              >
                <Icon name="arrow_downward" aria-hidden />
              </button>
              <button
                type="button"
                className="token-remove"
                aria-label={t("selector.remove_relation")}
                title={t("selector.remove_relation")}
                onClick={() => onRemove(index)}
              >
                <Icon name="close" aria-hidden />
              </button>
            </>
          )}
        </div>
      ))}
      {onAdd && items.length < maxItems && (
        <button type="button" className="token-list-add" disabled={disabled} onClick={onAdd}>
          <Icon name="add" aria-hidden /> {addLabel ?? t("selector.pick_element")}
        </button>
      )}
    </div>
  );
}
