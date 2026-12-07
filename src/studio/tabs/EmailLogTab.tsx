// E-Mail-Log tab of the Verwaltungsbereich (editor-style email log):
// newest send attempts with status and error messages. Requires
// settings.manage.
import { useEffect, useState } from "react";

import { apiJson } from "../../api/client";
import { messageOf } from "./messages";

interface EmailLogRow {
  id: number;
  document_id?: number;
  subject: string;
  recipients: string[];
  status: "sent" | "error" | "unknown";
  sent_by?: number;
  actor_kind?: "system";
  error?: string;
  sent_at: string;
}

export function EmailLogTab() {
  const [rows, setRows] = useState<EmailLogRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    void apiJson<EmailLogRow[]>("/emails")
      .then(setRows)
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(load, []);

  return (
    <div className="email-log-tab">
      <h2>E-Mail-Log</h2>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="sidebar-action" onClick={load}>
        Aktualisieren
      </button>
      <table className="predefined-table">
        <thead>
          <tr>
            <th>Status</th>
            <th>Betreff</th>
            <th>Empfänger</th>
            <th>Gesendet</th>
            <th>Autor</th>
            <th>Dokument</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.status === "sent" ? "Gesendet" : row.status === "unknown" ? "Unklar – möglicherweise zugestellt" : "Fehlgeschlagen"}</td>
              <td>{row.subject}</td>
              <td>{row.recipients.join(", ")}</td>
              <td>{new Date(row.sent_at).toLocaleString("de-DE")}</td>
              <td>{row.actor_kind === "system" ? "System" : row.sent_by != null ? `Benutzer ${row.sent_by}` : "Unbekannt"}</td>
              <td>
                {row.document_id ? (
                  <a href={`/admin/documents/${row.document_id}`}>
                    Seite {row.document_id}
                  </a>
                ) : (
                  "—"
                )}
              </td>
              <td>{row.error && <span role="alert">{row.error}</span>}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7}>Noch keine Versendungen.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
