// E-Mail-Log tab of the Verwaltungsbereich (editor-style email log):
// newest send attempts with status and error messages. Requires
// settings.manage.
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { pushErrorToast } from "../../ui/toastStore";
import { AdminWorkspace } from "../../ui/AdminWorkspace";

interface EmailLogRow {
  id: number;
  document_id?: number;
  subject: string;
  recipients: string[];
  status: "sent" | "error";
  error?: string;
  sent_at: string;
}

export function EmailLogTab() {
  const t = useT();
  const [rows, setRows] = useState<EmailLogRow[]>([]);

  const load = () => {
    void apiJson<EmailLogRow[]>("/emails")
      .then(setRows)
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(load, []);

  return (
    <AdminWorkspace
      title={t("emaillog.title")}
      actions={
        <button type="button" className="sidebar-action" onClick={load}>
          {t("common.refresh")}
        </button>
      }
    >
      <table className="predefined-table">
        <thead>
          <tr>
            <th>{t("common.status")}</th>
            <th>{t("documents.email_subject")}</th>
            <th>{t("emaillog.recipient")}</th>
            <th>{t("emaillog.sent")}</th>
            <th>{t("emaillog.document")}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td><span role="img" aria-label={row.status === "sent" ? t("emaillog.sent") : t("common.error")}><Icon name={row.status === "sent" ? "check" : "close"} aria-hidden /></span></td>
              <td>{row.subject}</td>
              <td>{row.recipients.join(", ")}</td>
              <td>{new Date(row.sent_at).toLocaleString("de-DE")}</td>
              <td>
                {row.document_id ? (
                  <a href={`/admin/documents/${row.document_id}`}>
                    {t("emaillog.document_ref")} {row.document_id}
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
              <td colSpan={6}>{t("emaillog.none_yet")}</td>
            </tr>
          )}
        </tbody>
      </table>
    </AdminWorkspace>
  );
}
