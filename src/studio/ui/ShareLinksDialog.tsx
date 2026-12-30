// Creates and ends the time-limited links of one page or file. The server
// keeps only a hash, so the address is shown once after creating it.
import { useEffect, useState } from "react";

import { createShareLink, deleteShareLink, listShareLinks, type ShareKind, type ShareLink } from "../../api/shareLinks";
import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { shareEnd, shareEndValid, shareRange } from "../shared/shareRange";
import { DateTimePicker } from "./DateTimePicker";
import { uiConfirm } from "./dialogs";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { StudioButton } from "./StudioButton";
import { pushErrorToast, useToastStore } from "./toastStore";

const MIN_PASSWORD = 8;

const endTime = (value: string) =>
  new Date(value).toLocaleString(document.documentElement.lang || undefined, { dateStyle: "medium", timeStyle: "short" });

interface Props {
  kind: ShareKind;
  id: number;
  path: string;
  onClose: () => void;
}

export function ShareLinksDialog({ kind, id, path, onClose }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken) ?? "";
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [failure, setFailure] = useState("");
  const [label, setLabel] = useState("");
  const [password, setPassword] = useState("");
  const range = shareRange(new Date());
  const [until, setUntil] = useState(range.suggested);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listShareLinks(kind, id)
      .then((items) => { if (!cancelled) setLinks(items); })
      .catch((error) => { if (!cancelled) setFailure(messageOf(error)); });
    return () => { cancelled = true; };
  }, [kind, id]);

  const create = async () => {
    setBusy(true);
    try {
      const { path: created, ...link } = await createShareLink(csrfToken, kind, id, { label: label.trim(), password, expires_at: shareEnd(until) });
      setAddress(new URL(created, window.location.origin).href);
      setLinks((current) => [...(current ?? []), link]);
      setLabel("");
      setPassword("");
    } catch (error) {
      pushErrorToast(messageOf(error));
    }
    setBusy(false);
  };

  const remove = async (link: ShareLink) => {
    if (!await uiConfirm(t("share.delete_confirm"), { title: t("share.delete"), confirmLabel: t("share.delete"), danger: true })) return;
    setBusy(true);
    try {
      await deleteShareLink(csrfToken, link.id);
      setLinks((current) => (current ?? []).filter((candidate) => candidate.id !== link.id));
      setAddress("");
    } catch (error) {
      pushErrorToast(messageOf(error));
    }
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      useToastStore.getState().push(t("elements.copied_to_clipboard"), "success");
    } catch (error) {
      pushErrorToast(messageOf(error));
    }
  };

  const dateWrong = !shareEndValid(until, new Date());
  const passwordShort = password !== "" && [...password].length < MIN_PASSWORD;

  return (
    <Modal title={t("share.title")} subtitle={path} icon="link" onClose={onClose} closeDisabled={busy} dismissOnBackdrop={false}
      footer={<button type="button" disabled={busy} onClick={onClose}>{t("common.close")}</button>}
    >
      <div className="modal-form share-links">
        {failure ? <p className="hint" role="alert">{failure}</p> : (
          <>
            <p className="hint">{t(kind === "asset" ? "share.hint_asset" : "share.hint_document")}</p>
            <form onSubmit={(event) => { event.preventDefault(); if (!passwordShort && !dateWrong) void create(); }}>
              <label className="field">
                <span>{t("share.label")}</span>
                <input type="text" maxLength={120} value={label} disabled={busy} placeholder={t("share.label_placeholder")} onChange={(event) => setLabel(event.target.value)} />
              </label>
              <div className="share-links-row">
                <div className="field">
                  <span>{t("share.valid_until")}</span>
                  <DateTimePicker mode="datetime" value={until} min={range.min} max={range.max} ariaLabel={t("share.valid_until")} disabled={busy} onChange={setUntil} />
                </div>
                <label className="field">
                  <span>{t("share.password")}</span>
                  <input type="text" autoComplete="off" spellCheck={false} maxLength={128} value={password} disabled={busy} aria-invalid={passwordShort}
                    placeholder={t("share.password_optional")} onChange={(event) => setPassword(event.target.value)} />
                </label>
              </div>
              {dateWrong && <p className="hint">{t("share.time_range", { count: range.days })}</p>}
              {passwordShort && <p className="hint">{t("share.password_short")}</p>}
              <StudioButton type="submit" variant="primary" busy={busy} disabled={links === null || passwordShort || dateWrong}>{t("share.create")}</StudioButton>
            </form>
            {address && (
              <div className="share-links-address" role="status">
                <span>{t("share.created")}</span>
                <div className="share-links-copy">
                  <input type="text" readOnly value={address} aria-label={t("share.address")} onFocus={(event) => event.target.select()} />
                  <StudioButton icon="content_copy" onClick={() => void copy()}>{t("share.copy")}</StudioButton>
                </div>
              </div>
            )}
            {links !== null && links.length > 0 && (
              <section className="share-links-active">
                <h3 id="share-links-active">{t("share.active")}</h3>
                <ul aria-labelledby="share-links-active">
                  {links.map((link) => {
                    const kindLabel = link.has_password ? t("share.has_password") : t("share.no_password");
                    return (
                      <li key={link.id}>
                        <span className="share-links-icon" role="img" aria-label={kindLabel} title={kindLabel}>
                          <Icon name={link.has_password ? "lock" : "link"} aria-hidden />
                        </span>
                        <div>
                          <strong>{link.label || t("share.unnamed")}</strong>
                          <small>{t("share.details", { date: endTime(link.expires_at), user: link.created_by, count: link.uses })}</small>
                        </div>
                        <button type="button" className="icon-button" disabled={busy} title={t("share.delete")} aria-label={`${t("share.delete")} ${link.label}`} onClick={() => void remove(link)}>
                          <Icon name="delete" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
