// Tags of an element.
import { useMemo, useState } from "react";

import type { Tag } from "../../../api/elements";
import { useT } from "../../i18n";
import { AssignedTagsTable } from "../../ui/AssignedTagsTable";
import { Icon } from "../../ui/Icon";
import { TagTreePicker } from "../../ui/TagTreePicker";
import { useToastStore } from "../../ui/toastStore";

// TagList: tag tree (all tags, searchable) and the assigned tags as
// chips, side by side as two cards. Changes stage locally and persist
// with the element save (like properties); "apply to children" runs
// immediately.
export function TagList({
  tags,
  assigned,
  busy,
  onToggle,
  onApplyToChildren,
}: {
  tags: Tag[];
  assigned: Tag[];
  busy: boolean;
  onToggle: (tag: Tag, assigned: boolean) => Promise<void>;
  onApplyToChildren: (tagIDs: number[]) => Promise<void>;
}) {
  const t = useT();
  const [applying, setApplying] = useState(false);
  const assignedIDs = useMemo(() => new Set(assigned.map((tag) => tag.id)), [assigned]);

  const applyToChildren = async () => {
    setApplying(true);
    try {
      await onApplyToChildren([...assignedIDs]);
      useToastStore.getState().push(t("tags.applied_children", { count: assignedIDs.size }), "success");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="tags-assignment">
      <section className="studio-card tags-assignment-picker">
        <header>
          <Icon name="account_tree" aria-hidden />
          <h4>{t("tags.all_tags")}</h4>
          <span className="studio-pill">{tags.length}</span>
        </header>
        <TagTreePicker
          tags={tags}
          selectedIDs={assignedIDs}
          disabled={busy}
          onToggle={(tag, isAssigned) => void onToggle(tag, isAssigned)}
        />
      </section>
      <section className="studio-card tags-assignment-detail">
        <header>
          <Icon name="sell" aria-hidden />
          <h4>{t("tags.assigned_title")}</h4>
          <span className="studio-pill">{assigned.length}</span>
          <button
            type="button"
            className="studio-card-head-action"
            disabled={busy || applying || assigned.length === 0}
            title={t("tags.apply_children")}
            onClick={() => void applyToChildren()}
          >
            <Icon name="subdirectory_arrow_right" aria-hidden /> {t("tags.apply_children")}
          </button>
        </header>
        <AssignedTagsTable
          tags={tags}
          assigned={assigned}
          busy={busy}
          onRemove={(tag) => void onToggle(tag, true)}
        />
        <p className="hint">{t("tags.assign_hint")}</p>
      </section>
    </div>
  );
}
