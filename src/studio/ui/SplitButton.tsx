import { useRef, useState, type ReactNode } from "react";
import { MenuLevel, type FooterMoreMenuItem } from "./FooterMoreMenu";
import { StudioButton, type StudioButtonProps } from "./StudioButton";
import { useMenuNavigation } from "./useMenuNavigation";

export interface SplitButtonProps {
  children: ReactNode;
  onClick: () => void;
  // Related actions in the attached menu. Without any, only the button remains.
  items: FooterMoreMenuItem[];
  // Accessible name of the arrow that opens the menu.
  menuLabel: string;
  icon?: string;
  variant?: StudioButtonProps["variant"];
  disabled?: boolean;
}

// A main action with related actions behind an attached arrow. The menu
// opens upwards, since the button sits in the footer of an editor.
export function SplitButton({ children, onClick, items, menuLabel, icon, variant, disabled }: SplitButtonProps) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useMenuNavigation(menu, open, close);

  const main = <StudioButton icon={icon} variant={variant} disabled={disabled} onClick={onClick}>{children}</StudioButton>;
  if (items.length === 0) return main;

  return (
    <div className="split-button">
      {main}
      <div ref={menu} className="split-button-menu">
        <StudioButton className="split-button-toggle" variant={variant} disabled={disabled}
          icon={open ? "expand_more" : "expand_less"} aria-label={menuLabel} title={menuLabel}
          aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
        {open && <MenuLevel items={items} close={close} />}
      </div>
    </div>
  );
}
