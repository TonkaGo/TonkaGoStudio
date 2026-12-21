// One mail of the log: envelope, the parameters the sender passed and
// the HTML as it was sent. The preview runs in a sandboxed frame (the
// server adds a matching Content-Security-Policy): no scripts, no forms,
// no access to the studio.
import { StudioButton } from "../../ui/StudioButton";
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";

export interface EmailLogRow {
  id: number;
  document_id?: number | null;
  subject: string;
  sender?: string;
  recipients: string[] | null;
  reply_to?: string[] | null;
  cc?: string[] | null;
  bcc?: string[] | null;
  status: string;
  error?: string;
  sent_at: string;
  has_content: boolean;
}

interface EmailLogEntry extends EmailLogRow {
  params?: unknown;
  attachments?: { name: string; type: string; size: number }[] | null;
}

type Section = "preview" | "params";

export function EmailLogDetail({ id, onClose, onOpenDocument }: { id: number; onClose: () => void; onOpenDocument: (documentId: number) => void }) {
  const t = useT();
  const [entry, setEntry] = useState<EmailLogEntry | null>(null);
  const [error, setError] = useState("");
  const [section, setSection] = useState<Section>("preview");

  useEffect(() => {
    let active = true;
    void apiJson<EmailLogEntry>(`/emails/${id}`)
      .then((loaded) => { if (active) setEntry(loaded); })
      .catch((err) => { if (active) setError(messageOf(err)); });
    return () => { active = false; };
  }, [id]);

  const params = paramRows(entry?.params);
  const attachments = entry?.attachments ?? [];
  const facts: [string, string][] = entry
    ? ([
        [t("emaillog.sent"), new Date(entry.sent_at).toLocaleString()],
        [t("documents.email_from"), entry.sender ?? ""],
        [t("documents.email_to"), list(entry.recipients)],
        [t("documents.email_cc"), list(entry.cc)],
        [t("documents.email_bcc"), list(entry.bcc)],
        [t("documents.email_reply_to"), list(entry.reply_to)],
        [t("emaillog.attachments"), attachments.map((file) => `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`).join(", ")],
      ] as [string, string][]).filter(([, value]) => value !== "")
    : [];

  return (
    <Modal
      title={entry?.subject || t("emaillog.title")}
      subtitle={entry?.status === "error" ? t("common.error") : undefined}
      icon="mail"
      iconTone={entry?.status === "error" ? "danger" : "default"}
      size="xl"
      onClose={onClose}
      footer={
        <>
          {entry?.document_id ? (
            <StudioButton icon="open_in_new" onClick={() => onOpenDocument(entry.document_id!)}>
              {t("emaillog.open_document")}
            </StudioButton>
          ) : null}
          <StudioButton variant="primary" onClick={onClose}>{t("common.close")}</StudioButton>
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {entry && (
        <div className="email-log-detail">
          {entry.error && <p className="email-log-error" role="alert">{entry.error}</p>}
          <dl className="email-log-facts">
            {facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <div className="document-panel-modes" role="tablist" aria-label={t("emaillog.title")}>
            <button type="button" role="tab" aria-selected={section === "preview"} className={section === "preview" ? "is-active" : undefined} onClick={() => setSection("preview")}>
              <Icon name="visibility" aria-hidden /> {t("emaillog.preview")}
            </button>
            <button type="button" role="tab" aria-selected={section === "params"} className={section === "params" ? "is-active" : undefined} onClick={() => setSection("params")}>
              <Icon name="data_object" aria-hidden /> {t("emaillog.params")} ({params.length})
            </button>
          </div>
          {section === "preview" ? (
            entry.has_content ? (
              <iframe className="email-log-preview" title={t("emaillog.preview")} src={`/admin/api/v1/emails/${entry.id}/preview`} sandbox="" referrerPolicy="no-referrer" />
            ) : (
              <p className="hint">{t("emaillog.no_content")}</p>
            )
          ) : params.length > 0 ? (
            <>
              <table className="studio-card-table email-log-params">
                <tbody>
                  {params.map(([name, value]) => (
                    <tr key={name}>
                      <th scope="row"><code>{name}</code></th>
                      <td><pre>{value}</pre></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">{t("emaillog.masked_hint")}</p>
            </>
          ) : (
            <p className="hint">{t("emaillog.no_params")}</p>
          )}
        </div>
      )}
    </Modal>
  );
}

function list(values: string[] | null | undefined): string {
  return (values ?? []).join(", ");
}

function paramRows(params: unknown): [string, string][] {
  if (params === null || params === undefined) return [];
  const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2) ?? "");
  if (typeof params !== "object" || Array.isArray(params)) return [["—", text(params)]];
  return Object.entries(params as Record<string, unknown>).map(([name, value]) => [name, text(value)]);
}
