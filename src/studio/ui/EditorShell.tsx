// EditorShell: the shared outer chrome of the three element
// editors (documents, assets, objects) — header row (section
// subnav + element id jump), scrollable body and the sticky
// action footer. Each editor keeps its specialized inner
// layouts (preview, panels, sidebar); the shell only owns the
// consistent frame so all three read the same Studio UI.
import type { ReactNode } from "react";

export function EditorShell({
  className,
  header,
  footer,
  children,
}: {
  className?: string;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`editor-shell${className ? ` ${className}` : ""}`}>
      {header}
      {children}
      {footer}
    </div>
  );
}
