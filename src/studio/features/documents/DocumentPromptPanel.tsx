// DocumentPromptPanel: a bundle prompt panel in the page editor's settings
// sidebar (e.g. "page builder with AI"). The studio sends the prompt plus
// the page structure it knows (areas and allowed bricks) area by area to
// the bundle endpoint; after every area the bundle changed, the page
// reloads, so the result builds up visibly in the editor. The bundle
// writes drafts through its host API only; nothing is published.
import { useT } from "../../i18n";
import { useState } from "react";

import type { DocumentPanelRequest, ModuleDocumentPanelSpec } from "../../sdk/sdkStore";
import { Icon } from "../../ui/Icon";
import { StudioSelect } from "../../ui/StudioSelect";
import { SidebarGroup } from "../../ui/SettingsSidebar";
import type { AreaRule, BrickTypeView } from "./iframeLayoutTypes";

interface Message {
  role: "user" | "assistant" | "error";
  text: string;
}

interface Props {
  spec: ModuleDocumentPanelSpec;
  documentId: number;
  language: string;
  areas: string[];
  areaRules: Record<string, AreaRule>;
  brickTypes: BrickTypeView[];
  // prepare saves the current editor state first (the bundle builds on
  // the saved working draft); false aborts the run.
  prepare: () => Promise<boolean>;
  // onChanged reloads the page data and the editor preview.
  onChanged: () => Promise<void>;
}

const ALL = "*";

export function DocumentPromptPanel({ spec, documentId, language, areas, areaRules, brickTypes, prepare, onChanged }: Props) {
  const t = useT();
  const [prompt, setPrompt] = useState("");
  const [target, setTarget] = useState(ALL);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const run = async () => {
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true);
    setPrompt("");
    const history = messages
      .filter((message) => message.role !== "error")
      .slice(-6)
      .map((message) => ({ role: message.role as "user" | "assistant", text: message.text.slice(0, 1000) }));
    setMessages((current) => [...current, { role: "user", text }]);
    try {
      if (!(await prepare())) {
        setMessages((current) => [...current, { role: "error", text: t("documents.ai_builder_unsaved") }]);
        return;
      }
      const targets = target === ALL ? areas : [target];
      const structure: Pick<DocumentPanelRequest, "areas" | "bricks"> = {
        areas: areas.map((name) => ({ name, allowed: areaRules[name]?.allowed ?? null, limit: areaRules[name]?.limit ?? 0 })),
        bricks: brickTypes.map((brick) => ({
          key: brick.key,
          label: brick.label,
          description: brick.description,
          fields: brick.fields.map((field) => ({
            name: field.name,
            type: field.type,
            label: field.label,
            options: field.options?.map((option) => option.value),
          })),
        })),
      };
      for (const area of targets) {
        setStatus(t("documents.ai_builder_working", { area }));
        const response = await spec.send({ id: documentId, prompt: text, area, language, history, ...structure });
        const reply = (typeof response.message === "string" ? response.message : "").slice(0, 2000);
        if (reply) {
          setMessages((current) => [...current, { role: "assistant", text: reply }]);
        }
        if (response.changed) {
          await onChanged();
        }
      }
    } catch (err) {
      setMessages((current) => [...current, { role: "error", text: err instanceof Error ? err.message : String(err) }]);
    } finally {
      setStatus("");
      setBusy(false);
    }
  };

  return (
    <div className="document-prompt-panel">
      <SidebarGroup>
        {spec.description && (
          <p className="hint sidebar-hint"><Icon name="info" aria-hidden /> {spec.description}</p>
        )}
        <div className="document-prompt-log" aria-live="polite">
          {messages.length === 0 && (
            <div className="document-prompt-empty">
              <Icon name={spec.icon ?? "auto_awesome"} aria-hidden />
              <span>{t("documents.ai_builder_empty")}</span>
            </div>
          )}
          {messages.map((message, index) => (
            <div key={index} className={`document-prompt-message is-${message.role}`}>
              {message.role !== "user" && (
                <Icon name={message.role === "error" ? "error" : spec.icon ?? "auto_awesome"} aria-hidden />
              )}
              <span>{message.text}</span>
            </div>
          ))}
          {status && (
            <div className="document-prompt-status">
              <span className="document-prompt-spinner" aria-hidden />
              <span>{status}</span>
            </div>
          )}
        </div>
      </SidebarGroup>
      <SidebarGroup title={t("documents.ai_builder_request")} icon="edit_note">
        {areas.length > 1 && (
          <label className="studio-field">
            <span>{t("documents.ai_builder_area")}</span>
            <StudioSelect
              value={target}
              onChange={setTarget}
              options={[{ value: ALL, label: t("documents.ai_builder_all_areas") }, ...areas.map((area) => ({ value: area, label: area }))]}
              ariaLabel={t("documents.ai_builder_area")}
            />
          </label>
        )}
        <textarea
          className="document-prompt-input"
          rows={5}
          value={prompt}
          placeholder={spec.placeholder || t("documents.ai_builder_placeholder")}
          disabled={busy}
          aria-label={t("documents.ai_builder_request")}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void run();
            }
          }}
        />
        <button type="button" className="primary document-prompt-send" disabled={busy || prompt.trim() === "" || areas.length === 0} onClick={() => void run()}>
          <Icon name={busy ? "hourglass_top" : spec.icon ?? "auto_awesome"} aria-hidden /> {busy ? t("documents.ai_builder_busy") : t("documents.ai_builder_send")}
        </button>
        <p className="hint sidebar-hint"><Icon name="draft" aria-hidden /> {t("documents.ai_builder_draft_hint")}</p>
      </SidebarGroup>
    </div>
  );
}
