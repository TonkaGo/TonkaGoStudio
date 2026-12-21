import { StudioTextarea } from "../../ui/StudioFormElements";
// Prompt bar of an image-editor tool (e.g. AI editing of the AI
// bundle). It lives inside the editor's main column, directly above the
// canvas: prompt, quick actions, the mask brush (painted on the image
// itself) and, once a preview is shown, compare / discard / apply.

import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import type { ModuleImageToolPreset, ModuleImageToolSpec } from "../../sdk/sdkStore";

interface Props {
  tool: ModuleImageToolSpec;
  prompt: string;
  onPrompt: (value: string) => void;
  busy: boolean;
  message: { text: string; error: boolean } | null;
  onDismissMessage: () => void;
  hasPreview: boolean;
  hasMask: boolean;
  brush: number;
  onBrush: (value: number) => void;
  eraser: boolean;
  onEraser: (value: boolean) => void;
  onClearMask: () => void;
  onGenerate: (preset?: ModuleImageToolPreset) => void;
  onCompare: (showOriginal: boolean) => void;
  onDiscard: () => void;
  onApply: () => void;
  onClose: () => void;
  locked: boolean;
}

export function ImageAiBar({
  tool, prompt, onPrompt, busy, message, onDismissMessage, hasPreview, hasMask, brush, onBrush, eraser, onEraser,
  onClearMask, onGenerate, onCompare, onDiscard, onApply, onClose, locked,
}: Props) {
  const t = useT();
  return (
    <div className={`image-ai-bar${busy ? " is-busy" : ""}`} aria-busy={busy}>
      {/* Errors (missing provider, failed request, missing input) as an
          orange banner right above the prompt; info stays below. */}
      {message?.error && (
        <div className="image-ai-alert" role="alert">
          <Icon name="warning" aria-hidden />
          <span className="image-ai-alert-text">{message.text}</span>
          <button type="button" className="image-ai-alert-close" onClick={onDismissMessage} aria-label={t("common.close")} title={t("common.close")}>
            <Icon name="close" aria-hidden />
          </button>
        </div>
      )}
      <div className="image-ai-row">
        <StudioTextarea
          className="image-ai-prompt"
          rows={2}
          maxLength={2000}
          value={prompt}
          disabled={busy}
          placeholder={tool.placeholder || t("assets.ai_prompt_placeholder")}
          aria-label={tool.label}
          onChange={(event) => onPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onGenerate();
            }
          }}
        />
        <div className="image-ai-main-actions">
          <button type="button" className="primary" disabled={busy || locked || !prompt.trim()} onClick={() => onGenerate()}>
            <Icon name={busy ? "progress_activity" : tool.icon || "auto_awesome"} className={busy ? "is-spinning" : undefined} aria-hidden />
            {busy ? t("assets.ai_working") : t("assets.ai_generate")}
          </button>
          <button type="button" className="ghost" onClick={onClose} title={t("assets.ai_close")} aria-label={t("assets.ai_close")}>
            <Icon name="close" aria-hidden />
          </button>
        </div>
      </div>

      <div className="image-ai-row is-tools">
        {tool.presets.length > 0 && (
          <div className="image-ai-presets" role="group" aria-label={t("assets.ai_quick")}>
            {tool.presets.map((preset) => (
              <button key={preset.key} type="button" className="image-editor-chip" disabled={busy || locked}
                title={preset.needsMask && !hasMask ? t("assets.ai_mask_required") : preset.label}
                onClick={() => onGenerate(preset)}>
                {preset.icon && <Icon name={preset.icon} aria-hidden />} {preset.label}
              </button>
            ))}
          </div>
        )}
        <div className="image-ai-brush" role="group" aria-label={t("assets.ai_mark")}>
          <button type="button" className="image-editor-chip" aria-pressed={!eraser} onClick={() => onEraser(false)} title={t("assets.ai_mark")}>
            <Icon name="brush" aria-hidden /> {t("assets.ai_mark")}
          </button>
          <button type="button" className="image-editor-chip" aria-pressed={eraser} onClick={() => onEraser(true)} title={t("assets.ai_eraser")}>
            <Icon name="ink_eraser" aria-hidden />
          </button>
          <label className="image-ai-brush-size" title={t("assets.ai_brush_size")}>
            <span className="sr-only">{t("assets.ai_brush_size")}</span>
            <input type="range" min={6} max={160} value={brush} onChange={(event) => onBrush(Number(event.target.value))} />
          </label>
          <button type="button" className="image-editor-chip" disabled={!hasMask} onClick={onClearMask}>
            <Icon name="layers_clear" aria-hidden /> {t("assets.ai_clear_mask")}
          </button>
        </div>
      </div>

      {hasPreview && (
        <div className="image-ai-row is-result">
          <button type="button" className="image-editor-chip"
            onPointerDown={() => onCompare(true)} onPointerUp={() => onCompare(false)} onPointerLeave={() => onCompare(false)}
            onKeyDown={(event) => { if (event.key === " ") onCompare(true); }} onKeyUp={() => onCompare(false)}
            title={t("assets.ai_compare")}>
            <Icon name="compare" aria-hidden /> {t("assets.ai_before")}
          </button>
          <span className="image-ai-note">{t("assets.ai_continue_hint")}</span>
          <button type="button" disabled={busy} onClick={onDiscard}>
            <Icon name="undo" aria-hidden /> {t("assets.ai_discard")}
          </button>
          <button type="button" className="primary" disabled={busy || locked} onClick={onApply}>
            <Icon name="check" aria-hidden /> {t("assets.ai_apply")}
          </button>
        </div>
      )}

      {message && !message.error && (
        <p className="image-ai-message" role="status">
          <Icon name="info" aria-hidden /> {message.text}
        </p>
      )}
    </div>
  );
}
