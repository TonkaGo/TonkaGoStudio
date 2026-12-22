// Select of one tag, labelled with its path in the tag tree.
import { useEffect, useMemo, useState } from "react";

import { listTags, type Tag } from "../../api/elements";
import { messageOf } from "../shared/messages";
import { StudioSelect } from "./StudioSelect";
import { tagPath } from "./TagTreePicker";
import { pushErrorToast } from "./toastStore";

export function TagSelect({ value, emptyLabel, ariaLabel, onChange }: {
  value: number;
  emptyLabel: string;
  ariaLabel: string;
  onChange: (id: number) => void;
}) {
  const [tags, setTags] = useState<Tag[]>([]);
  useEffect(() => {
    let live = true;
    listTags()
      .then((loaded) => { if (live) setTags(loaded); })
      .catch((error) => { if (live) pushErrorToast(messageOf(error)); });
    return () => { live = false; };
  }, []);
  const options = useMemo(
    () => tags.map((tag) => ({ value: String(tag.id), label: tagPath(tags, tag).slice(1) })).sort((a, b) => a.label.localeCompare(b.label)),
    [tags],
  );
  return (
    <StudioSelect
      value={value ? String(value) : ""}
      ariaLabel={ariaLabel}
      searchable
      options={[{ value: "", label: emptyLabel }, ...options]}
      onChange={(next) => onChange(Number(next) || 0)}
    />
  );
}
