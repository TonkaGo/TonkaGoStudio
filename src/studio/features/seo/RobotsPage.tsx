import { StudioTextarea } from "../../ui/StudioFormElements";
// SEO → robots.txt: one editor per site (and a global default). The file
// is stored as the website setting "robots_txt" (site row, else the global
// row, else the core default) and served by the core at /robots.txt.
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { listSites, type DocumentSite } from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { AdminWorkspace } from "../../ui/AdminWorkspace";
import { Icon } from "../../ui/Icon";
import { ReloadButton } from "../../ui/ReloadButton";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { blocksEverything, defaultRobots, lintRobots, robotsTemplate, type RobotsTemplate } from "./robots";

const SETTING = "robots_txt";

interface SettingRow {
  id: number;
  site_id: number | null;
  name: string;
  language: string | null;
  value: string;
}

/** A scope is the global default (siteId null) or one site. */
interface Scope {
  key: string;
  siteId: number | null;
  label: string;
  base: string;
}

function baseOf(site: DocumentSite | null): string {
  const domain = site?.domains?.[0];
  return domain ? `https://${domain}` : "https://<domain>";
}

export function RobotsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [sites, setSites] = useState<DocumentSite[]>([]);
  // scope key → stored row (own file); missing = none.
  const [rows, setRows] = useState<Record<string, SettingRow | undefined>>({});
  const [activeKey, setActiveKey] = useState("global");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const scopes: Scope[] = useMemo(
    () => [
      { key: "global", siteId: null, label: t("seo.scope_global"), base: baseOf(sites.find((site) => site.is_effective_default) ?? sites[0] ?? null) },
      ...sites.map((site) => ({ key: `site-${site.id}`, siteId: site.id, label: site.name || site.key, base: baseOf(site) })),
    ],
    [sites, t],
  );
  const active = scopes.find((scope) => scope.key === activeKey) ?? scopes[0];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const siteList = await listSites().catch(() => [] as DocumentSite[]);
      setSites(siteList);
      const next: Record<string, SettingRow | undefined> = {};
      const pick = (list: SettingRow[], siteId: number | null) =>
        list.find((row) => row.name === SETTING && row.site_id === siteId && !row.language);
      const globalList = await apiJson<{ settings: SettingRow[] }>("/website-settings");
      next.global = pick(globalList.settings, null);
      await Promise.all(
        siteList.map(async (site) => {
          const list = await apiJson<{ settings: SettingRow[] }>(`/website-settings?site_id=${site.id}`);
          next[`site-${site.id}`] = pick(list.settings, site.id);
        }),
      );
      setRows(next);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The editor shows the active scope's own file.
  const activeRow = active ? rows[active.key] : undefined;
  useEffect(() => {
    setDraft(activeRow?.value ?? "");
  }, [activeKey, activeRow?.id, activeRow?.value]);

  /** Effective text of a scope: own file, else the global one, else "" (default). */
  const effectiveOf = (scope: Scope): { text: string; source: "own" | "global" | "default" } => {
    const own = rows[scope.key]?.value.trim();
    if (own) return { text: own, source: "own" };
    const inherited = rows.global?.value.trim();
    if (scope.siteId !== null && inherited) return { text: inherited, source: "global" };
    return { text: "", source: "default" };
  };

  const issues = useMemo(() => lintRobots(draft), [draft]);
  const dirty = draft !== (activeRow?.value ?? "");
  const shownText = draft.trim() ? draft.trim() + "\n" : active ? defaultRobots(active.base) : "";

  const save = async () => {
    if (!active) return;
    if (!draft.trim()) {
      await reset(false);
      return;
    }
    setBusy(true);
    try {
      const payload = JSON.stringify({ site_id: active.siteId, name: SETTING, type: "text", language: null, value: draft });
      if (activeRow) {
        await apiJson(`/website-settings/${activeRow.id}`, { method: "PUT", body: payload }, csrfToken ?? "");
      } else {
        await apiJson("/website-settings", { method: "POST", body: payload }, csrfToken ?? "");
      }
      useToastStore.getState().push(t("seo.saved"), "success");
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (confirm = true) => {
    if (!active || !activeRow) {
      setDraft("");
      return;
    }
    if (confirm && !(await uiConfirm(t("seo.reset_confirm", { name: active.label }), { title: t("seo.reset"), confirmLabel: t("seo.reset"), danger: true }))) return;
    setBusy(true);
    try {
      await apiFetch(`/website-settings/${activeRow.id}`, { method: "DELETE" }, csrfToken ?? "");
      useToastStore.getState().push(t("seo.reset_done"), "success");
      await load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const applyTemplate = (kind: RobotsTemplate) => {
    if (active) setDraft(robotsTemplate(kind, active.base));
  };

  const statusOf = (scope: Scope) => {
    const effective = effectiveOf(scope);
    const blocked = effective.text ? blocksEverything(effective.text) : false;
    return { effective, blocked };
  };

  return (
    <AdminWorkspace
      title={t("seo.robots_title")}
      icon="manage_search"
      meta={t("seo.robots_meta")}
      actions={<ReloadButton onReload={() => load()} disabled={loading} />}
      footerLabel={t("seo.robots_title")}
      footerInfo={active ? t("seo.served_at", { url: `${active.base}/robots.txt` }) : ""}
      footerActions={(
        <>
          <button type="button" disabled={busy || !activeRow} onClick={() => void reset()}>
            <Icon name="restart_alt" aria-hidden /> {t("seo.reset")}
          </button>
          <button type="button" className="primary" disabled={busy || !dirty} onClick={() => void save()}>
            <Icon name="save" aria-hidden /> {t("common.save")}
          </button>
        </>
      )}
    >
      <div className="seo-robots">
        <ul className="seo-scopes" aria-label={t("seo.scopes")}>
          {scopes.map((scope) => {
            const { effective, blocked } = statusOf(scope);
            return (
              <li key={scope.key}>
                <button type="button" className={scope.key === active?.key ? "is-active" : ""} onClick={() => setActiveKey(scope.key)}>
                  <span className="seo-scope-name">
                    <Icon name={scope.siteId === null ? "public" : "language"} aria-hidden /> {scope.label}
                  </span>
                  <span className="seo-scope-status">
                    <span className="studio-pill">
                      {effective.source === "own" ? t("seo.status_own") : effective.source === "global" ? t("seo.status_global") : t("seo.status_default")}
                    </span>
                    {blocked && <span className="studio-pill is-danger">{t("seo.status_blocked")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="seo-editor">
          <div className="seo-templates">
            <span className="hint">{t("seo.templates")}</span>
            <button type="button" className="ghost" onClick={() => applyTemplate("allow")}>{t("seo.template_allow")}</button>
            <button type="button" className="ghost" onClick={() => applyTemplate("admin")}>{t("seo.template_admin")}</button>
            <button type="button" className="ghost" onClick={() => applyTemplate("block")}>{t("seo.template_block")}</button>
          </div>
          <StudioTextarea
            className="seo-textarea"
            value={draft}
            spellCheck={false}
            rows={12}
            placeholder={active ? defaultRobots(active.base) : ""}
            aria-label={t("seo.editor_label")}
            onChange={(event) => setDraft(event.target.value)}
          />
          {blocksEverything(draft) && (
            <p className="seo-warning"><Icon name="warning" aria-hidden /> {t("seo.blocked_warning")}</p>
          )}
          {issues.length === 0 ? (
            draft.trim() && <p className="hint"><Icon name="check_circle" aria-hidden /> {t("seo.lint_ok")}</p>
          ) : (
            <ul className="seo-issues">
              {issues.map((issue) => (
                <li key={`${issue.line}-${issue.code}`} className={issue.severity === "error" ? "is-error" : ""}>
                  {t("seo.lint_line", { line: issue.line })}: {t(`seo.lint_${issue.code}`)}
                </li>
              ))}
            </ul>
          )}
          <h3>{t("seo.preview")}</h3>
          <pre className="seo-preview">{shownText}</pre>
          {!draft.trim() && <p className="hint">{t("seo.empty_hint")}</p>}
        </div>
      </div>
    </AdminWorkspace>
  );
}
