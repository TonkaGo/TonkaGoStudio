// Settings sidebar of the document editor.
import type { Document } from "../../../api/documents";
import type { Language } from "../../../api/languages";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { SidebarGroup } from "../../ui/SettingsSidebar";
import { StudioField, StudioInput, StudioSwitch, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { DocumentTranslationsPanel } from "./DocumentTranslationsPanel";
import { PageCachePanel } from "./PageCachePanel";
import { seoLimits } from "./PageQuality";
import type { DocumentSettings } from "./documentSettings";

// Character counter for SEO fields: neutral up to the recommendation,
// warning above it.
function LengthHint({ value, max }: { value: string; max: number }) {
  const length = value.length;
  return <span className={`sidebar-counter${length > max ? " is-over" : ""}`}>{length} / {max}</span>;
}

export function DocumentSettingsSidebar({
  document,
  settings,
  documentTemplates,
  emailTemplates,
  documentControllers,
  languages,
  onPatch,
  section,
  defaultSender,
  busy,
  onSendEmail,
  warmOnPublish,
  setWarmOnPublish,
}: {
  document: Document;
  settings: DocumentSettings;
  documentTemplates: { name: string; label: string }[];
  emailTemplates: { name: string; label: string }[];
  documentControllers: { key: string; template: string; site_key?: string; has_page: boolean; has_form: boolean; default: boolean }[];
  languages: Language[];
  onPatch: (patch: Partial<DocumentSettings>) => void;
  section: string;
  defaultSender: string;
  busy: boolean;
  onSendEmail: () => void;
  warmOnPublish: boolean;
  setWarmOnPublish: (enabled: boolean) => void;
}) {
  const t = useT();
  // Controllers registered for a template run with it by themselves.
  const controllers = documentControllers.filter((c) => !c.default || c.key === settings.controller);
  // The own template of a controller counts only when the theme has the file.
  const ownTemplate = (key: string) => {
    const own = documentControllers.find((c) => c.key === key && !c.default)?.template;
    return documentTemplates.some((template) => template.name === own) ? own : undefined;
  };
  const controllerOptions = [
    { value: "", label: t("documents.controller_default") },
    ...controllers.map((c) => ({ value: c.key, label: c.key, description: ownTemplate(c.key) })),
  ];
  const controllerHint = t(controllers.length > 0 ? "documents.controller_hint" : "documents.controller_none");
  const controllerView = ownTemplate(settings.controller);
  const templateHint = controllerView
    ? t("documents.template_by_controller", { template: controllerView })
    : t("documents.template_save_hint");
  if (document.type === "email") {
    return (
      <>
        <SidebarGroup title={t("documents.email_message")} icon="mail">
          <StudioField label={t("documents.email_subject")}>
            <StudioInput value={settings.email_subject} onChange={(event) => onPatch({ email_subject: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_from")} hint={t("documents.email_from_hint")}>
            <StudioInput value={settings.email_from} placeholder={defaultSender} onChange={(event) => onPatch({ email_from: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_to")} hint={t("documents.email_to_hint")}>
            <StudioInput value={settings.email_to} onChange={(event) => onPatch({ email_to: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_cc")}>
            <StudioInput value={settings.email_cc} onChange={(event) => onPatch({ email_cc: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_bcc")}>
            <StudioInput value={settings.email_bcc} onChange={(event) => onPatch({ email_bcc: event.target.value })} />
          </StudioField>
          <StudioField label={t("documents.email_reply_to")}>
            <StudioInput value={settings.email_reply_to} onChange={(event) => onPatch({ email_reply_to: event.target.value })} />
          </StudioField>
          <p className="hint">{t("documents.body_publish_hint")}</p>
        </SidebarGroup>
        <SidebarGroup title={t("documents.send_email")} icon="send">
          <button type="button" className="document-prompt-send" disabled={busy || settings.email_to.trim() === ""} onClick={onSendEmail}>
            <Icon name="send" aria-hidden /> {t("documents.send_now")}
          </button>
          <p className="hint">{t(settings.email_to.trim() === "" ? "documents.send_needs_recipient" : "documents.send_now_hint")}</p>
        </SidebarGroup>
        <SidebarGroup title={t("documents.configuration")} icon="tune">
          <StudioField label={t("documents.email_template")} hint={t("documents.template_save_hint")}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.template.startsWith("site/emails/") ? settings.template : ""}
              options={[
                { value: "", label: t("documents.keep_current_body") },
                ...emailTemplates.map((template) => ({
                  value: template.name,
                  label: template.name.endsWith(".inky.html")
                    ? "Foundation Inky - " + template.label.replace(/\.inky$/, "")
                    : template.label,
                })),
              ]}
              onChange={(value) => onPatch({ template: value })}
            />
          </StudioField>
          {settings.template.startsWith("site/emails/") && <p className="hint">{t("documents.absolute_urls_hint")}</p>}
          <StudioField label={t("documents.controller")} hint={controllerHint}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.controller}
              options={controllerOptions}
              onChange={(value) => onPatch({ controller: value })}
            />
          </StudioField>
        </SidebarGroup>
      </>
    );
  }
  if (section === "content") {
    return (
      <>
        <SidebarGroup title={t("documents.configuration")} icon="tune">
          {document.type === "document" && (
            <StudioField label={t("documents.controller")} hint={controllerHint}>
              <StudioSelect
                searchable
                missingLabel={t("documents.template_missing")}
                value={settings.controller}
                options={controllerOptions}
                onChange={(value) => onPatch({ controller: value })}
              />
            </StudioField>
          )}
          <StudioField label={t("documents.template")} hint={templateHint}>
            <StudioSelect
              searchable
              missingLabel={t("documents.template_missing")}
              value={settings.template}
              options={documentTemplates.map((template) => ({ value: template.name, label: template.name }))}
              onChange={(value) => onPatch({ template: value })}
            />
          </StudioField>
        </SidebarGroup>
        {document.type === "document" && (
          <SidebarGroup title={t("documents.static_generator")} icon="bolt">
            <div className="studio-setting">
              <div>
                <strong>{t("documents.static_enabled")}</strong>
              </div>
              <StudioSwitch
                checked={settings.static_enabled}
                ariaLabel={t("documents.static_enabled")}
                onChange={(checked) => onPatch({ static_enabled: checked })}
              />
            </div>
            <StudioField label={t("documents.static_lifetime_minutes")}>
              <StudioInput
                type="number"
                min={0}
                disabled={!settings.static_enabled}
                value={String(settings.static_lifetime_minutes)}
                onChange={(event) => onPatch({ static_lifetime_minutes: parseInt(event.target.value, 10) || 0 })}
              />
            </StudioField>
            <PageCachePanel document={document} busy={busy} warm={warmOnPublish} setWarm={setWarmOnPublish} />
          </SidebarGroup>
        )}
      </>
    );
  }
  if (section === "language") {
    return (
      <>
        <SidebarGroup>
          <StudioField label={t("documents.language")}>
            <LanguagePicker
              value={settings.language}
              onChange={(code) => onPatch({ language: code })}
              languages={languages}
              filterable
              ariaLabel={t("documents.language")}
            />
          </StudioField>
        </SidebarGroup>
        {(document.type === "document" || document.type === "snippet") && (
          <DocumentTranslationsPanel documentId={document.id} revision={document} />
        )}
      </>
    );
  }
  if (section === "seo") {
    return (
      <SidebarGroup>
        <StudioField label={t("documents.seo_title")} hint={<LengthHint value={settings.seo_title} max={seoLimits.seo_title} />}>
          <StudioInput value={settings.seo_title} onChange={(event) => onPatch({ seo_title: event.target.value })} />
        </StudioField>
        <StudioField label={t("documents.seo_description")} hint={<LengthHint value={settings.seo_description} max={seoLimits.seo_description} />}>
          <StudioTextarea value={settings.seo_description} onChange={(event) => onPatch({ seo_description: event.target.value })} rows={4} />
        </StudioField>
        <StudioField label="Canonical">
          <StudioInput value={settings.seo_canonical} placeholder="https://…" onChange={(event) => onPatch({ seo_canonical: event.target.value })} />
        </StudioField>
        <StudioField label="Robots">
          <StudioInput value={settings.seo_robots} placeholder="index, follow" onChange={(event) => onPatch({ seo_robots: event.target.value })} />
        </StudioField>
      </SidebarGroup>
    );
  }
  if (section === "navigation") {
    return (
      <SidebarGroup>
        <StudioField label={t("documents.nav_name")}>
          <StudioInput value={settings.nav_name} onChange={(event) => onPatch({ nav_name: event.target.value })} />
        </StudioField>
        <StudioField label={t("documents.nav_title")}>
          <StudioInput value={settings.nav_title} onChange={(event) => onPatch({ nav_title: event.target.value })} />
        </StudioField>
        <div className="studio-setting">
          <div><strong>{t("documents.hide_navigation")}</strong></div>
          <StudioSwitch
            checked={settings.nav_hidden}
            ariaLabel={t("documents.hide_navigation")}
            onChange={(checked) => onPatch({ nav_hidden: checked })}
          />
        </div>
      </SidebarGroup>
    );
  }
  return null;
}
