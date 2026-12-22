import { useState } from "react";

import { useT } from "../../i18n";

// Technical details of a log entry, rendered only while open.
export function LogDetails({ value }: { value: unknown }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <details className="event-log-details" onToggle={event => setOpen(event.currentTarget.open)}
      onKeyDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      <summary>{t("eventlog.details")}</summary>
      {open && <pre>{JSON.stringify(value, null, 2)}</pre>}
    </details>
  );
}
