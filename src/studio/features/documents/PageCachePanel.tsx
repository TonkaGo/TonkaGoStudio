// Cache settings of a page.
import { useEffect, useState } from "react";

import { documentCache, type CacheAction, type Document, type PageCache } from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { SidebarFact } from "../../ui/SettingsSidebar";
import { StudioSwitch } from "../../ui/StudioFormElements";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

export function PageCachePanel({ document, busy, warm, setWarm }: {
  document: Document;
  busy: boolean;
  warm: boolean;
  setWarm: (enabled: boolean) => void;
}) {
  const t = useT();
  const csrf = useAuthStore((s) => s.csrfToken);
  const toast = useToastStore((s) => s.push);
  const [status, setStatus] = useState<PageCache | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setStatus(null);
    void documentCache(document.id).then((info) => {
      if (active) setStatus(info);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [document]);

  if (!status) return failed ? <p className="hint">{t("documents.cache_failed")}</p> : null;
  const run = async (action: CacheAction) => {
    if (action === "site" && !await uiConfirm(t("documents.cache_confirm", { site: status.site }))) return;
    setPending(true);
    try {
      const info = await documentCache(document.id, action, csrf ?? "");
      setStatus(info);
      if (action === "warm" && !info.stored) pushErrorToast(t(`documents.cache_${info.reason || "skipped"}`));
      else toast(t(action === "warm" ? "documents.cache_warmed" : "documents.cache_cleared"), "success");
    } catch {
      pushErrorToast(t("documents.cache_failed"));
    } finally {
      setPending(false);
    }
  };
  const disabled = busy || pending;
  const blocked = !!status.reason && !["skipped", "unpublished"].includes(status.reason);
  return <>
    <SidebarFact label={t("documents.cache_mode")}>{t(`documents.cache_${status.mode}`)}</SidebarFact>
    <SidebarFact label={t("documents.static_last_generated")}>
      {status.generated_at ? new Date(status.generated_at).toLocaleString() : t("documents.static_never")}
    </SidebarFact>
    {status.reason && <p className="hint">{t(`documents.cache_${status.reason}`)}</p>}
    {status.can_page && <>
      {(!blocked || warm) && <div className="studio-setting">
        <strong>{t("documents.cache_after")}</strong>
        <StudioSwitch checked={warm} ariaLabel={t("documents.cache_after")} onChange={setWarm} />
      </div>}
      <button type="button" className="document-prompt-send" disabled={disabled || blocked || !document.published} onClick={() => void run("warm")}>{t("documents.cache_warm")}</button>
      <button type="button" className="document-prompt-send" disabled={disabled} onClick={() => void run("clear")}>{t("documents.cache_clear")}</button>
    </>}
    {status.can_site && <button type="button" className="document-prompt-send" disabled={disabled} onClick={() => void run("site")}>{t("documents.cache_site")}</button>}
  </>;
}
