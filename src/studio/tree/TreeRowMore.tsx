import { useT } from "../i18n";
import { Icon } from "../ui/Icon";

// TreeRowMore opens the context menu of a tree row below its button, for
// touch and keyboard users without a right click.
export function TreeRowMore({ onOpen }: { onOpen: (position: { x: number; y: number }) => void }) {
  const t = useT();
  return (
    <button
      type="button"
      className="tree-row-more"
      aria-label={t("common.actions")}
      onClick={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.left, y: rect.bottom });
      }}
    >
      <Icon name="more_vert" aria-hidden />
    </button>
  );
}
