import { StudioButton } from "./StudioButton";

// What a page can create. The same action fills the button in the page
// head and the one in an empty list.
export interface CreateAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export function CreateButton({ label, onClick, disabled }: CreateAction) {
  return (
    <StudioButton icon="add" variant="primary" disabled={disabled} onClick={onClick}>
      {label}
    </StudioButton>
  );
}
