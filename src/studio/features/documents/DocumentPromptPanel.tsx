import { StudioButton } from "../../ui/StudioButton";
import { StudioTextarea } from "../../ui/StudioFormElements";
// DocumentPromptPanel: a bundle prompt panel in the page editor's settings
// sidebar. Two modes:
//   - "areas" (e.g. "page builder with AI"): the studio sends the prompt
//     plus the page structure (areas, allowed bricks) area by area; after
//     every area the bundle changed, the page reloads, so the result
//     builds up visibly. The bundle writes drafts through its host API.
//   - "page" (e.g. "theme & bricks with AI"): one request for the page;
//     the bundle answers with a file proposal (diff + security review)
//     that changes nothing until the user applies it; undo restores.
// The log survives a reload: the bundle stores it per page (history).
import { useT } from "../../i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { DocumentPanelProposal, DocumentPanelRequest, DocumentPanelResponse, ModuleDocumentPanelSpec } from "../../sdk/sdkStore";
import { Icon } from "../../ui/Icon";
import { StudioSelect } from "../../ui/StudioSelect";
import { SidebarGroup } from "../../ui/SettingsSidebar";
import type { AreaRule, BrickTypeView } from "./iframeLayoutTypes";

interface Message {
  role: "user" | "assistant" | "error";
  text: string;
  user?: string;
  at?: string;
  proposal?: DocumentPanelProposal;
}

const ROLES = new Set(["user", "assistant", "error"]);

function runId(): string {
  // crypto.randomUUID exists in secure contexts only (the studio may run
  // on plain http in a local network).
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

interface Props {
  spec: ModuleDocumentPanelSpec;
  documentId: number;
  language: string;
  areas: string[];
  areaRules: Record<string, AreaRule>;
  brickTypes: BrickTypeView[];
  // prepare puts the current editor state into the user's private draft
  // (no version; the bundle builds on it); false aborts the run.
  prepare: () => Promise<boolean>;
  // onChanged takes over the changed area as unsaved changes and reloads
  // the editor preview.
  onChanged: (area: string) => Promise<void>;
  // undo restores the content from before the last request.
  undo: () => Promise<void>;
}

const ALL = "*";

export function DocumentPromptPanel({ spec, documentId, language, areas, areaRules, brickTypes, prepare, onChanged, undo }: Props) {
  const [undoable, setUndoable] = useState(false);
  const t = useT();
  const pageMode = spec.mode === "page";
  const [prompt, setPrompt] = useState("");
  const [target, setTarget] = useState(ALL);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(Boolean(spec.history));
  const log = useRef<HTMLDivElement>(null);

  // The stored history of the page; messages of this session that came
  // in meanwhile stay below it.
  const { history: loadHistory } = spec;
  useEffect(() => {
    if (!loadHistory) return;
    let active = true;
    setLoading(true);
    loadHistory(documentId)
      .then((stored) => {
        if (!active) return;
        const entries = (Array.isArray(stored?.messages) ? stored.messages : []).filter((entry) => ROLES.has(entry?.role) && typeof entry.text === "string");
        setMessages((current) => [...entries, ...current]);
      })
      .catch(() => undefined) // without history the panel still works
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId, loadHistory]);

  const scrollToEnd = () => {
    const element = log.current;
    if (element) element.scrollTop = element.scrollHeight;
  };
  // New text and the progress line are always in view.
  useLayoutEffect(scrollToEnd, [messages, status, loading]);
  // Hidden panels have no height: jump to the end when the panel shows up
  // (section opened, mode switched).
  useEffect(() => {
    const element = log.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) scrollToEnd();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const structure = (): Pick<DocumentPanelRequest, "areas" | "bricks"> => ({
    areas: (areas ?? []).map((name) => ({ name, allowed: areaRules[name]?.allowed ?? null, limit: areaRules[name]?.limit ?? 0 })),
    bricks: brickTypes.map((brick) => ({
      key: brick.key,
      label: brick.label,
      description: brick.description,
      // Bricks without fields arrive as null (Go nil slice). Image lists
      // (gallery, slider) are settings, but content as well.
      fields: [...(brick.fields ?? []), ...(brick.settings ?? []).filter((field) => field.type === "assetlist")].map((field) => ({
        name: field.name,
        type: field.type,
        label: field.label,
        options: field.options?.map((option) => option.value),
        asset_types: field.allowed_asset_types,
      })),
    })),
  });

  const reply = (response: DocumentPanelResponse) => {
    const text = (typeof response.message === "string" ? response.message : "").slice(0, 2000);
    if (text || response.proposal) {
      setMessages((current) => [...current, { role: "assistant", text, proposal: response.proposal }]);
    }
  };

  const run = async () => {
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true);
    setPrompt("");
    const history = messages
      .filter((message) => message.role !== "error")
      .slice(-6)
      .map((message) => ({ role: message.role as "user" | "assistant", text: message.text.slice(0, 1000) }));
    setMessages((current) => [...current, { role: "user", text, at: new Date().toISOString() }]);
    const id = runId();
    try {
      if (pageMode) {
        setStatus(t("documents.ai_theme_working"));
        const response = await spec.send({ id: documentId, prompt: text, area: "", language, history, run: id, ...structure() });
        reply(response);
        if (response.changed) await onChanged("");
        return;
      }
      if (!(await prepare())) {
        setMessages((current) => [...current, { role: "error", text: t("documents.ai_builder_handover_failed") }]);
        return;
      }
      setUndoable(false);
      const targets = target === ALL ? areas : [target];
      const pageStructure = structure();
      for (const area of targets) {
        setStatus(t("documents.ai_builder_working", { area }));
        const response = await spec.send({ id: documentId, prompt: text, area, language, history, run: id, ...pageStructure });
        reply(response);
        if (response.changed) {
          await onChanged(area);
          setUndoable(true);
        }
      }
    } catch (err) {
      setMessages((current) => [...current, { role: "error", text: err instanceof Error ? err.message : String(err) }]);
    } finally {
      setStatus("");
      setBusy(false);
    }
  };

  // decide applies, discards or undoes a proposal; the card shows the
  // new status, the log gets the bundle's message.
  const decide = async (index: number, proposal: DocumentPanelProposal, action: "apply" | "discard" | "undo") => {
    if (busy) return;
    setBusy(true);
    setStatus(t(action === "apply" ? "documents.ai_theme_applying" : action === "undo" ? "documents.ai_theme_undoing" : "documents.ai_theme_discarding"));
    try {
      const response = await spec.send({ id: documentId, prompt: "", area: "", language, history: [], areas: [], bricks: [], action, proposal: proposal.id });
      if (response.proposal) {
        const updated = response.proposal;
        setMessages((current) => current.map((message, position) => (position === index ? { ...message, proposal: updated } : message)));
      }
      const text = typeof response.message === "string" ? response.message.slice(0, 2000) : "";
      if (text) setMessages((current) => [...current, { role: "assistant", text }]);
      if (response.changed) await onChanged("");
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
        <div className="document-prompt-log" aria-live="polite" ref={log}>
          {loading && (
            <div className="document-prompt-status">
              <span className="document-prompt-spinner" aria-hidden />
              <span>{t("documents.ai_history_loading")}</span>
            </div>
          )}
          {!loading && messages.length === 0 && (
            <div className="document-prompt-empty">
              <Icon name={spec.icon ?? "auto_awesome"} aria-hidden />
              <span>{t(pageMode ? "documents.ai_theme_empty" : "documents.ai_builder_empty")}</span>
            </div>
          )}
          {messages.map((message, index) => (
            <div key={index} className={`document-prompt-message is-${message.role}${message.proposal ? " has-proposal" : ""}`}>
              {message.role !== "user" && (
                <Icon name={message.role === "error" ? "error" : spec.icon ?? "auto_awesome"} aria-hidden />
              )}
              <div className="document-prompt-message-body">
                {message.text && <span>{message.text}</span>}
                {(message.user || message.at) && (
                  <span className="document-prompt-meta">
                    {[message.user, message.at && new Date(message.at).toLocaleString()].filter(Boolean).join(" · ")}
                  </span>
                )}
                {message.proposal && (
                  <ProposalCard proposal={message.proposal} busy={busy} onDecide={(action) => void decide(index, message.proposal!, action)} />
                )}
              </div>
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
        {!pageMode && areas.length > 1 && (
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
        <StudioTextarea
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
        <button type="button" className="primary document-prompt-send" disabled={busy || prompt.trim() === "" || (!pageMode && areas.length === 0)} onClick={() => void run()}>
          <Icon name={busy ? "hourglass_top" : spec.icon ?? "auto_awesome"} aria-hidden /> {busy ? t("documents.ai_builder_busy") : t("documents.ai_builder_send")}
        </button>
        {undoable && (
          <button
            type="button"
            className="document-prompt-undo"
            disabled={busy}
            onClick={() => {
              setUndoable(false);
              setMessages((current) => [...current, { role: "assistant", text: t("documents.ai_builder_undone") }]);
              void undo();
            }}
          >
            <Icon name="undo" aria-hidden /> {t("documents.ai_builder_undo")}
          </button>
        )}
        <p className="hint sidebar-hint">
          <Icon name={pageMode ? "verified_user" : "draft"} aria-hidden /> {t(pageMode ? "documents.ai_theme_hint" : "documents.ai_builder_unsaved_hint")}
        </p>
      </SidebarGroup>
    </div>
  );
}

interface ProposalCardProps {
  proposal: DocumentPanelProposal;
  busy: boolean;
  onDecide: (action: "apply" | "discard" | "undo") => void;
}

function ProposalCard({ proposal, busy, onDecide }: ProposalCardProps) {
  const t = useT();
  const findings = proposal.review?.findings ?? [];
  const files = proposal.files ?? [];
  const safe = Boolean(proposal.review?.ok) && !proposal.blocked;
  const writable = files.some((file) => !file.download);
  const statusLabel: Record<string, string> = {
    pending: t("documents.ai_theme_status_pending"),
    applied: t("documents.ai_theme_status_applied"),
    discarded: t("documents.ai_theme_status_discarded"),
    undone: t("documents.ai_theme_status_undone"),
  };
  // AI bundles before v0.2.0-beta.4 send German codes.
  const isNew = (change: string) => change === "new" || change === "neu";
  const isDeleted = (change: string) => change === "deleted" || change === "gelöscht";
  const changeLabel = (change: string) =>
    isNew(change) ? t("documents.ai_theme_new") : isDeleted(change) ? t("documents.ai_theme_deleted") : t("documents.ai_theme_changed");
  const changeClass = (change: string) => (isNew(change) ? "is-new" : isDeleted(change) ? "is-deleted" : "is-changed");
  return (
    <div className={`document-proposal${proposal.blocked ? " is-blocked" : ""}`}>
      <div className={`document-proposal-review ${safe ? "is-ok" : "is-blocked"}`}>
        <Icon name={safe ? "verified_user" : "gpp_bad"} aria-hidden />
        <span>{safe ? t("documents.ai_theme_review_ok") : t("documents.ai_theme_review_blocked")}</span>
      </div>
      {findings.length > 0 && (
        <ul className="document-proposal-findings">
          {findings.map((finding, index) => <li key={index}>{finding}</li>)}
        </ul>
      )}
      <ul className="document-proposal-files">
        {files.map((file) => (
          <li key={file.path}>
            <details>
              <summary>
                <span className={`document-proposal-change ${file.download ? "is-download" : changeClass(file.change)}`}>
                  {file.download ? t("documents.ai_theme_download_only") : changeLabel(file.change)}
                </span>
                <code>{file.path}</code>
                <span className="document-proposal-stats">+{file.added} −{file.removed}</span>
              </summary>
              {file.download && (
                <button type="button" className="ghost document-proposal-download" disabled={!safe} onClick={() => downloadFile(file.path, file.content ?? "")}>
                  <Icon name="download" aria-hidden /> {t("documents.ai_theme_download")}
                </button>
              )}
              <pre className="document-proposal-diff">
                {(file.diff ?? "").split("\n").map((line, index) => (
                  <span key={index} className={line.startsWith("+ ") ? "is-add" : line.startsWith("- ") ? "is-del" : undefined}>{line + "\n"}</span>
                ))}
              </pre>
            </details>
          </li>
        ))}
      </ul>
      <div className="document-proposal-actions">
        <span className="document-proposal-status">{statusLabel[proposal.status] ?? proposal.status}</span>
        {proposal.status === "pending" && (
          <>
            <StudioButton icon="close" variant="ghost" disabled={busy} onClick={() => onDecide("discard")}>
              {t("documents.ai_theme_discard")}
            </StudioButton>
            {writable && (
              <StudioButton icon="check" variant="primary" disabled={busy || proposal.blocked} onClick={() => onDecide("apply")}>
                {t("documents.ai_theme_apply")}
              </StudioButton>
            )}
          </>
        )}
        {proposal.status === "applied" && (
          <StudioButton icon="undo" variant="ghost" disabled={busy} onClick={() => onDecide("undo")}>
            {t("documents.ai_theme_undo")}
          </StudioButton>
        )}
      </div>
    </div>
  );
}

// downloadFile offers a proposed file (never written by the studio) as a
// download; the browser saves it under its base name.
function downloadFile(path: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = path.split("/").pop() || "proposal.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PanelGroup {
  key: string;
  label: string;
  icon: string;
  panels: ModuleDocumentPanelSpec[];
}

// panelGroups merges panels with the same group into one sidebar
// section (order of first appearance); ungrouped panels stay single.
export function panelGroups(panels: ModuleDocumentPanelSpec[]): PanelGroup[] {
  const groups: PanelGroup[] = [];
  for (const panel of panels) {
    const key = panel.group || panel.key;
    const existing = groups.find((group) => group.key === key);
    if (existing) {
      existing.panels.push(panel);
      continue;
    }
    groups.push({
      key,
      label: (panel.group && panel.groupLabel) || panel.label,
      icon: (panel.group && panel.groupIcon) || panel.icon || "auto_awesome",
      panels: [panel],
    });
  }
  return groups;
}

interface GroupProps extends Omit<Props, "spec" | "onChanged"> {
  panels: ModuleDocumentPanelSpec[];
  onChanged: (panel: ModuleDocumentPanelSpec, area: string) => Promise<void>;
}

// DocumentPanelGroup shows one panel, or several panels of a group with a
// mode switch. Every panel stays mounted, so each mode keeps its log.
export function DocumentPanelGroup({ panels, onChanged, ...rest }: GroupProps) {
  const t = useT();
  const [active, setActive] = useState(panels[0]?.key ?? "");
  const current = panels.some((panel) => panel.key === active) ? active : panels[0]?.key;
  let switcher: ReactNode = null;
  if (panels.length > 1) {
    switcher = (
      <div className="document-panel-modes" role="tablist" aria-label={t("documents.ai_panel_modes")}>
        {panels.map((panel) => (
          <button
            key={panel.key}
            type="button"
            role="tab"
            aria-selected={panel.key === current}
            className={panel.key === current ? "is-active" : undefined}
            onClick={() => setActive(panel.key)}
          >
            <Icon name={panel.icon ?? "auto_awesome"} aria-hidden /> {panel.label}
          </button>
        ))}
      </div>
    );
  }
  return (
    <>
      {switcher}
      {panels.map((panel) => (
        <div key={panel.key} hidden={panel.key !== current}>
          <DocumentPromptPanel spec={panel} {...rest} onChanged={(area) => onChanged(panel, area)} />
        </div>
      ))}
    </>
  );
}
