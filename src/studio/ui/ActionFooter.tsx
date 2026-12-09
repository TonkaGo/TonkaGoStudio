import type { ReactNode } from "react";

export function ActionFooter({ label, info, children }: {
  label: string;
  info: ReactNode;
  children: ReactNode;
}) {
  return (
    <footer className="studio-action-footer" aria-label={label}>
      <div className="studio-action-info">{info}</div>
      <div className="studio-toolbar-actions">{children}</div>
    </footer>
  );
}
