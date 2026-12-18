// Column chooser of a grid: pick the visible columns and their order;
// stored in the user's profile (see gridProfile).
import { useState } from "react";

import { useT } from "../i18n";
import type { ColumnDef } from "./gridProfile";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

interface ColumnChooserDialogProps {
  defs: ColumnDef[];
  /** Currently visible keys, in order. */
  visible: string[];
  busy?: boolean;
  onSave: (keys: string[]) => void;
  onReset: () => void;
  onClose: () => void;
}

/** Visible columns first (in order), then the hidden ones. */
function initialOrder(defs: ColumnDef[], visible: string[]): string[] {
  const hidden = defs.map((def) => def.key).filter((key) => !visible.includes(key));
  return [...visible, ...hidden];
}

export function ColumnChooserDialog({ defs, visible, busy = false, onSave, onReset, onClose }: ColumnChooserDialogProps) {
  const t = useT();
  const [order, setOrder] = useState(() => initialOrder(defs, visible));
  const [checked, setChecked] = useState(() => new Set(visible));
  const byKey = new Map(defs.map((def) => [def.key, def]));

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
  };
  const toggle = (key: string) => {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const selection = order.filter((key) => checked.has(key) || byKey.get(key)?.required);

  return (
    <Modal
      title={t("grid.columns_title")}
      subtitle={t("grid.columns_hint")}
      icon="view_column"
      size="sm"
      className="column-chooser"
      onClose={onClose}
      closeDisabled={busy}
      footer={(
        <>
          <button type="button" className="ghost" disabled={busy} onClick={onReset}>{t("grid.columns_reset")}</button>
          <span className="grid-spacer" />
          <button type="button" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
          <button type="button" className="primary" disabled={busy || selection.length === 0} onClick={() => onSave(selection)}>
            {t("common.save")}
          </button>
        </>
      )}
    >
      <ul className="column-chooser-list">
        {order.map((key, index) => {
          const def = byKey.get(key);
          if (!def) return null;
          const on = checked.has(key) || Boolean(def.required);
          return (
            <li key={key} className={`column-chooser-row${on ? "" : " is-hidden"}`}>
              <label>
                <input type="checkbox" checked={on} disabled={def.required} onChange={() => toggle(key)} />
                <span>{def.label}</span>
                {def.required && <span className="hint">{t("grid.columns_required")}</span>}
              </label>
              <span className="column-chooser-move">
                <button type="button" className="icon-button" disabled={index === 0} title={t("grid.move_up")} aria-label={t("grid.move_up")} onClick={() => move(index, -1)}>
                  <Icon name="keyboard_arrow_up" aria-hidden />
                </button>
                <button type="button" className="icon-button" disabled={index === order.length - 1} title={t("grid.move_down")} aria-label={t("grid.move_down")} onClick={() => move(index, 1)}>
                  <Icon name="keyboard_arrow_down" aria-hidden />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
