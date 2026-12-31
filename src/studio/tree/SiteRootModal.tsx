// Dialog that turns a page into the start page of a website.
import { useEffect, useRef, useState } from "react";

import { ApiError } from "../../api/client";
import {
  getDocument,
  listSites,
  saveDocumentSite,
  type Document,
  type DocumentSite,
} from "../../api/documents";
import { listLanguages } from "../../api/languages";
import { useAuthStore } from "../auth/authStore";
import { t, useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { ElementSelector } from "../ui/ElementSelector";
import { Icon } from "../ui/Icon";
import { MailProfileSelect } from "../ui/MailProfileSelect";
import { Modal } from "../ui/Modal";
import { isElementDrag, showDrop } from "../ui/dragDrop";
import { notifyTreeChanged } from "./SidebarSection";
import { StudioCheckbox, StudioInput, StudioTextarea } from "../ui/StudioFormElements";
import { StudioButton } from "../ui/StudioButton";

export function siteDomainList(mainDomain: string, additionalDomains: string): string[] {
  const main = mainDomain.trim();
  const additional = additionalDomains.split("\n").map((domain) => domain.trim()).filter(Boolean);
  if (!main && additional.length > 0) {
    throw new Error(t("tree.main_domain_required"));
  }
  return main ? [main, ...additional] : [];
}

function ErrorDocumentInput({ label, value, onChange, onPending }: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  onPending: (pending: boolean) => void;
}) {
  const t = useT();
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    let active = true;
    setPath("");
    setError(null);
    if (value !== null) {
      void getDocument(value)
        .then((page) => {
          if (active) setPath(page.path);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : t("tree.errordoc_load_failed"));
        });
    }
    return () => { active = false; };
  }, [value]);

  const choose = async (id: number) => {
    if (!Number.isSafeInteger(id) || id < 1) {
      setError(t("tree.invalid_document_id"));
      return;
    }
    const request = ++sequence.current;
    onPending(true);
    setError(null);
    try {
      const page = await getDocument(id);
      if (page.type !== "document") throw new Error(t("tree.errordoc_must_be_page"));
      if (request === sequence.current) onChange(page.id);
    } catch (err) {
      if (request === sequence.current) {
        setError(err instanceof Error ? err.message : t("tree.errordoc_pick_failed"));
      }
    } finally {
      if (request === sequence.current) onPending(false);
    }
  };

  return (
    <div className="field">
      <span>{label}</span>
      <div
        className="site-error-document"
        onDragOver={(event) => {
          const types = event.dataTransfer.types;
          if (isElementDrag(types)) showDrop(event, types.includes("text/tonkago-document") ? "into" : "invalid");
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!event.dataTransfer.types.includes("text/tonkago-document")) {
            setError(t("tree.drop_page_hint"));
            return;
          }
          void choose(Number(event.dataTransfer.getData("text/tonkago-document")));
        }}
      >
        <span className="site-error-document-path">{value === null ? t("tree.drop_page_here") : path || `#${value}`}</span>
        {value !== null && (
          <button type="button" aria-label={t("tree.errordoc_remove", { label: label })} onClick={() => {
            sequence.current += 1;
            onPending(false);
            onChange(null);
          }}><Icon name="close" aria-hidden /></button>
        )}
        <button type="button" aria-label={t("tree.errordoc_select", { label: label })} onClick={() => setSelectorOpen(true)}>
          <Icon name="folder_open" />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <ElementSelector open={selectorOpen} kinds={["document"]} title={label} onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => { void choose(id); }} />
    </div>
  );
}

export function SiteRootModal({ document, onClose }: { document: Document; onClose: () => void }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [site, setSite] = useState<DocumentSite | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mainDomain, setMainDomain] = useState("");
  const [additionalDomains, setAdditionalDomains] = useState("");
  const [languages, setLanguages] = useState<{ code: string; name: string }[]>([]);
  const [errorDocumentID, setErrorDocumentID] = useState<number | null>(null);
  const [errorDocuments, setErrorDocuments] = useState<Record<string, number>>({});
  const [mailProfile, setMailProfile] = useState("");
  const [mailFrom, setMailFrom] = useState("");
  const [redirectToMainDomain, setRedirectToMainDomain] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingInputs, setPendingInputs] = useState<Set<string>>(new Set());

  const setInputPending = (key: string, pending: boolean) => {
    setPendingInputs((current) => {
      const next = new Set(current);
      if (pending) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  useEffect(() => {
    void listSites()
      .then((rows) => {
        const existing = rows.find((row) => row.root_document_id === document.id);
        if (existing) {
          setSite(existing);
          setMainDomain(existing.domains[0] ?? "");
          setAdditionalDomains(existing.domains.slice(1).join("\n"));
          setErrorDocumentID(existing.error_document_id);
          setErrorDocuments(existing.error_documents ?? {});
          setMailProfile(existing.mail_profile ?? "");
          setMailFrom(existing.mail_from ?? "");
          setRedirectToMainDomain(existing.redirect_to_main_domain);
          setIsDefault(existing.is_default);
        }
        setLoaded(true);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t("tree.sites_load_failed")));
    void listLanguages()
      .then((loaded) => setLanguages(loaded.filter((language) => language.active)))
      .catch((err) => setError(err instanceof Error ? err.message : t("tree.languages_load_failed")));
  }, [document.id]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const domainList = siteDomainList(mainDomain, additionalDomains);
      await saveDocumentSite(csrfToken ?? "", site?.id ?? null, {
        root_document_id: document.id,
        domains: domainList,
        error_document_id: errorDocumentID,
        error_documents: errorDocuments,
        redirect_to_main_domain: redirectToMainDomain,
        is_default: isDefault,
        mail_from: mailFrom.trim(),
        mail_profile: site && mailProfile !== (site.mail_profile ?? "") ? mailProfile : undefined,
      });
      notifyTreeChanged();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(t("tree.domain_conflict"));
      } else {
        setError(messageOf(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={site ? t("tree.home_edit_title", { key: document.key }) : t("tree.convert_home_title", { key: document.key })}
      onClose={onClose} className="modal-form site-modal" backdropClassName="site-modal-backdrop" dismissOnBackdrop={false} blockDragEvents footer={
        <>
          <StudioButton onClick={onClose}>{t("common.cancel")}</StudioButton>
          <StudioButton variant="primary" disabled={busy || !loaded || pendingInputs.size > 0} onClick={() => void save()}>
            {site ? t("common.save") : t("tree.set_home")}
          </StudioButton>
        </>
      }>
        <label className="field">
          <span>{t("tree.main_domain")}</span>
          <StudioInput value={mainDomain} onChange={(event) => setMainDomain(event.target.value)} placeholder="example.com" />
        </label>
        <label className="field">
          <span>{t("tree.additional_domains")}</span>
          <StudioTextarea
            rows={3}
            value={additionalDomains}
            onChange={(event) => setAdditionalDomains(event.target.value)}
            placeholder="www.example.com"
          />
        </label>
        <label className="field checkbox-line">
          <span>{t("tree.use_default_home")}</span>
          <StudioCheckbox checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} />
        </label>
        <p>{t("tree.default_home_hint")}</p>
        <label className="field checkbox-line">
          <span>{t("tree.redirect_domains")}</span>
          <StudioCheckbox
            checked={redirectToMainDomain}
            onChange={(event) => setRedirectToMainDomain(event.target.checked)}
          />
        </label>
        <label className="field">
          <span>{t("settings.mail_from")}</span>
          <StudioInput value={mailFrom} placeholder={site?.effective_mail_from || "info@example.test"} onChange={(event) => setMailFrom(event.target.value)} />
        </label>
        <p>{t("settings.mail_from_hint")}</p>
        <MailProfileSelect names={site?.mail_profiles} value={mailProfile} onChange={setMailProfile} label={t("settings.smtp_profile")} inherit={t("settings.smtp_inherit")} />
        <fieldset className="field">
          <legend>{t("tree.errordocuments")}</legend>
          <ErrorDocumentInput label={t("tree.default_errordoc")} value={errorDocumentID} onChange={setErrorDocumentID}
            onPending={(pending) => setInputPending("default", pending)} />
            {languages.map((language) => (
              <ErrorDocumentInput key={language.code} label={t("tree.language_errordoc", { name: language.name, code: language.code })}
                value={errorDocuments[language.code] ?? null}
                onPending={(pending) => setInputPending(language.code, pending)}
                onChange={(value) => {
                  setErrorDocuments((current) => {
                    const next = { ...current };
                    if (value !== null) {
                      next[language.code] = value;
                    } else {
                      delete next[language.code];
                    }
                    return next;
                  });
                }} />
            ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
