import { CreateButton, type CreateAction } from "./CreateButton";
import { Icon } from "./Icon";

// Shown instead of a list without entries.
export function EmptyState({ icon, text, create }: { icon: string; text: string; create?: CreateAction }) {
  return (
    <div className="studio-empty">
      <Icon name={icon} aria-hidden />
      <strong>{text}</strong>
      {create && <CreateButton {...create} />}
    </div>
  );
}
