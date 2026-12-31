import { useCompactFooter } from "./ActionFooter";
import type { FooterMoreMenuItem } from "./FooterMoreMenu";
import { SplitButton } from "./SplitButton";
import { StudioButton } from "./StudioButton";

export interface PublishActionsProps {
  /** Saves without publishing. */
  save: { label: string; onClick: () => void; disabled?: boolean; title?: string };
  publish: { label: string; onClick: () => void };
  /** Further actions behind the arrow, for example unpublish. */
  items?: FooterMoreMenuItem[];
  menuLabel: string;
  disabled?: boolean;
}

// Save and publish in the footer of the editors. With little room saving
// moves into the menu of the publish button, so both stay on one line.
export function PublishActions({ save, publish, items = [], menuLabel, disabled = false }: PublishActionsProps) {
  const compact = useCompactFooter();
  const saveDisabled = disabled || save.disabled;
  const saveItem: FooterMoreMenuItem = { label: save.label, icon: "save", disabled: saveDisabled, onClick: save.onClick };
  return (
    <>
      {!compact && (
        <StudioButton icon="save" disabled={saveDisabled} title={save.title} onClick={save.onClick}>{save.label}</StudioButton>
      )}
      <SplitButton icon="publish" variant="primary" disabled={disabled} menuLabel={menuLabel}
        items={compact ? [saveItem, ...items] : items} onClick={publish.onClick}>
        {publish.label}
      </SplitButton>
    </>
  );
}
