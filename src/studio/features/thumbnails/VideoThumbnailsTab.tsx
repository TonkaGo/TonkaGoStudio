import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { useT } from "../../i18n";
import { useEffect, useId, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { uiConfirmDelete } from "../../ui/dialogs";
import { MAX_VARIANTS, SettingsBox, VariantHeader, VariantTabs, variantIcon, variantLabel } from "./ThumbnailParts";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import type { SectionNavItem } from "../../ui/SectionSubnav";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { Icon } from "../../ui/Icon";

interface VideoVariantRow {
  media: string;
  width: number;
  height: number;
  format?: string;
  quality?: number;
  high_resolution?: number;
  frame_time?: number;
}

interface VideoConfigRow {
  id: number;
  name: string;
  group: string;
  group_name?: string;
  description: string;
  width: number;
  height: number;
  mode: string;
  format: string;
  quality: number;
  high_resolution: number;
  frame_time: number;
  poster_format: string;
  responsive: boolean;
  responsive_variants?: VideoVariantRow[];
  preserve_color: boolean;
  preserve_metadata: boolean;
}

const emptyConfig = (): VideoConfigRow => ({
  id: 0,
  name: "",
  group: "",
  description: "",
  width: 1280,
  height: 720,
  mode: "fit",
  format: "auto",
  quality: 82,
  high_resolution: 1,
  frame_time: 1,
  poster_format: "jpeg",
  responsive: true,
  responsive_variants: [],
  preserve_color: false,
  preserve_metadata: false,
});

interface Props {
  configRef: number | string;
}

// VideoThumbnailsTab is the separate settings page for video
// renditions (editor-style): fewer options than image thumbnails —
// size, mode, output format, poster format/frame time, quality,
// high resolution and responsive variants per device width. The
// transcoding itself runs in the background (jobs manager).
export function VideoThumbnailsTab({ configRef }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [configs, setConfigs] = useState<VideoConfigRow[]>([]);
  const [draft, setDraft] = useState<VideoConfigRow>(emptyConfig);
  const [busy, setBusy] = useState(false);
  const initialId = String(configRef) === "new" ? "new" : Number(configRef) > 0 ? Number(configRef) : null;
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(initialId);
  const selected = typeof activeId === "number" ? configs.find((config) => config.id === activeId) : undefined;

  const load = () => {
    void apiJson<VideoConfigRow[]>("/video-thumbnails")
      .then(setConfigs)
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(load, []);

  const patchRow = (id: number, patch: Partial<VideoConfigRow>) => {
    setConfigs((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const create = async () => {
    setBusy(true);
    try {
      const response = await apiFetch("/video-thumbnails", { method: "POST", body: JSON.stringify(draft) }, csrfToken ?? "");
      const createdConfig = (await response.json()) as { id: number };
      useToastStore.getState().push(t("video_thumbnails.created", { name: draft.name }), "success");
      load();
      notifyTreeChanged();
      select(createdConfig.id);
      close("new");
      setDraft(emptyConfig());
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const update = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await apiFetch(`/video-thumbnails/${selected.id}`, {
        method: "PUT",
        body: JSON.stringify(selected),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("video_thumbnails.saved", { name: selected.name }), "success");
      load();
      notifyTreeChanged();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) return;
    if (!(await uiConfirmDelete(t("video_thumbnails.delete_confirm", { name: selected.name })))) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/video-thumbnails/${selected.id}`, { method: "DELETE" }, csrfToken ?? "");
      notifyTreeChanged();
      close(selected.id);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
    }
  };

  const patchDraft = (patch: Partial<VideoConfigRow>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <SettingsWorkspace
      items={configs.map((config) => ({ id: config.id, label: config.name, group: config.group_name ?? config.group ?? "", icon: <Icon name="movie" aria-hidden /> }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        close(id);
        load();
      }}
      onReorder={reorder}
      onCreate={() => select("new")}
      createLabel={t("video_thumbnails.new")}
      onReload={() => load()}
      reloadDisabled={busy}
      emptyHint={t("video_thumbnails.select_hint")}
      editorActions={
        activeId === "new" || (typeof activeId === "number" && selected)
          ? {
              busy: busy || (activeId === "new" && !draft.name),
              save: () => void (activeId === "new" ? create() : update()),
              discard: () => (activeId === "new" ? setDraft(emptyConfig()) : load()),
            }
          : undefined
      }
      footerActions={
        typeof activeId === "number" && selected ? (
          <StudioButton icon="delete"
            className="icon-button danger"
            aria-label={t("common.delete")}
            title={t("common.delete")}
            disabled={busy}
            onClick={() => void remove()} />
        ) : null
      }
    >
      {(active) =>
        active === "new" ? (
          <VideoConfigForm config={draft} busy={busy} onChange={patchDraft} onSave={() => void create()} hideActions />
        ) : typeof active === "number" && selected ? (
          <VideoConfigForm
            config={selected}
            busy={busy}
            onChange={(patch) => patchRow(selected.id, patch)}
            onSave={() => void update()}
            saveLabel={t("common.save")}
            hideActions
          />
        ) : null
      }
    </SettingsWorkspace>
  );
}

// Half of the standard size. A variant needs both sides; an automatic side
// of the standard output is filled in as 16:9.
export function variantSize(width: number, height: number): { width: number; height: number } {
  const fullWidth = width || Math.round((height || 720) * 16 / 9);
  const fullHeight = height || Math.round(fullWidth * 9 / 16);
  return { width: Math.max(1, Math.round(fullWidth / 2)), height: Math.max(1, Math.round(fullHeight / 2)) };
}

function VideoConfigForm({
  config,
  busy,
  onChange,
  onSave,
  saveLabel,
  hideActions,
}: {
  config: VideoConfigRow;
  busy: boolean;
  onChange: (patch: Partial<VideoConfigRow>) => void;
  onSave: () => void;
  saveLabel?: string;
  hideActions?: boolean;
}) {
  const t = useT();
  const stored = config.responsive_variants ?? [];
  const variants = config.responsive ? stored : [];
  const panelId = `video-thumbnail-panel-${useId().replace(/:/g, "")}`;
  const [activeTab, setActiveTab] = useState("standard");
  const mediaTabs: SectionNavItem[] = [
    { key: "standard", label: t("thumbnails.standard"), icon: "movie" },
    ...variants.map((variant, index) => ({
      key: `variant-${index}`,
      label: variantLabel(t, variant.media, index),
      icon: variantIcon(variant.media),
    })),
  ];

  useEffect(() => {
    setActiveTab("standard");
  }, [config.id]);

  const activeIndex = activeTab.startsWith("variant-") ? Number(activeTab.slice("variant-".length)) : -1;

  const updateVariant = (index: number, patch: Partial<VideoVariantRow>) => {
    onChange({ responsive_variants: variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)) });
  };

  const moveVariant = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= variants.length) return;
    const next = [...variants];
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ responsive_variants: next });
    setActiveTab(`variant-${target}`);
  };

  // Adding a variant turns responsive variants on and keeps the stored ones.
  const addVariant = (media: string) => {
    const existing = stored.findIndex((variant) => variant.media === media);
    if (existing < 0 && stored.length >= MAX_VARIANTS) return;
    onChange({
      responsive: true,
      responsive_variants: existing < 0 ? [...stored, { media, ...variantSize(config.width, config.height) }] : stored,
    });
    setActiveTab(`variant-${existing < 0 ? stored.length : existing}`);
  };

  const removeVariant = (index: number) => {
    onChange({ responsive_variants: variants.filter((_, i) => i !== index) });
    setActiveTab("standard");
  };

  return (
    <div className="user-form thumbnail-config-form">
      <fieldset className="thumbnail-general-settings">
        <legend>{t("video_thumbnails.general_settings")}</legend>
        <div className="thumbnail-config-grid">
          <label>{t("common.name")}
            <StudioInput value={config.name} disabled={config.id > 0} onChange={(event) => onChange({ name: event.target.value })} />
          </label>
          <label>{t("thumbnails.group")}
            <StudioInput value={config.group ?? ""} onChange={(event) => onChange({ group: event.target.value, group_name: event.target.value })} />
          </label>
          <label>{t("video_thumbnails.output_format")}
            <StudioSelect value={config.format} onChange={(selectedValue) => onChange({ format: selectedValue })}
              options={[
                { value: "auto", label: t("video_thumbnails.format_auto") },
                { value: "mp4", label: "MP4" },
                { value: "webm", label: "WebM" },
              ]}
            />
          </label>
        </div>
        <label>{t("thumbnails.description")}
          <StudioTextarea value={config.description ?? ""} onChange={(event) => onChange({ description: event.target.value })} />
        </label>
        <fieldset className="thumbnail-advanced-options">
          <legend>{t("video_thumbnails.advanced_options")}</legend>
          <div className="thumbnail-config-grid">
            <label>{t("video_thumbnails.quality")}
              <StudioInput type="number" min={1} max={100} value={config.quality} onChange={(event) => onChange({ quality: Number(event.target.value) })} />
            </label>
            <label>{t("video_thumbnails.high_resolution")}
              <StudioSelect value={String(config.high_resolution)} onChange={(selectedValue) => onChange({ high_resolution: Number(selectedValue) })}
                options={[
                  { value: "1", label: "1x" },
                  { value: "1.5", label: "1.5x" },
                  { value: "2", label: "2x" },
                ]}
              />
            </label>
          </div>
          <div className="thumbnail-checkbox-grid">
            <label><StudioCheckbox checked={config.responsive} onChange={(event) => onChange({ responsive: event.target.checked })} />
              {t("video_thumbnails.responsive")}</label>
            <label><StudioCheckbox checked={config.preserve_color} onChange={(event) => onChange({ preserve_color: event.target.checked })} />
              {t("video_thumbnails.preserve_color")}</label>
            <label><StudioCheckbox checked={config.preserve_metadata} onChange={(event) => onChange({ preserve_metadata: event.target.checked })} />
              {t("video_thumbnails.preserve_metadata")}</label>
          </div>
        </fieldset>
      </fieldset>

      <fieldset className="thumbnail-responsive">
        <legend>{t("thumbnails.responsive_variants")}</legend>
        <p className="hint">{t("video_thumbnails.hint")}</p>
        <VariantTabs items={mediaTabs} active={activeTab} onSelect={setActiveTab} panelId={panelId}
          used={variants.map((variant) => variant.media)} onAdd={addVariant} />
        <div id={panelId} className="thumbnail-media-tabpanel" role="tabpanel" aria-labelledby={`${panelId}-tab-${activeIndex + 1}`} tabIndex={0}>
        {activeIndex >= 0 && variants[activeIndex] ? (
          <VariantPanel
            variant={variants[activeIndex]}
            index={activeIndex}
            count={variants.length}
            base={config}
            onMove={(direction) => moveVariant(activeIndex, direction)}
            onChange={(patch) => updateVariant(activeIndex, patch)}
            onRemove={() => removeVariant(activeIndex)}
          />
        ) : (
          <BasePanel config={config} onChange={onChange} />
        )}
        </div>
      </fieldset>

      {!hideActions && (
        <div className="actions">
          <StudioButton icon="save" busy={busy} busyLabel={t("common.save_busy")} disabled={(config.id === 0 && !config.name)} onClick={onSave}>
            {(saveLabel ?? t("common.save"))}
          </StudioButton>
        </div>
      )}
    </div>
  );
}

type Patch<T> = (patch: Partial<T>) => void;

function BasePanel({ config, onChange }: { config: VideoConfigRow; onChange: Patch<VideoConfigRow> }) {
  const t = useT();
  return (
    <div className="thumbnail-media-settings">
      <SettingsBox title={t("video_thumbnails.size")} icon="aspect_ratio">
        <label>{t("video_thumbnails.width")}
          <StudioInput type="number" min={0} max={3840} value={config.width} onChange={(event) => onChange({ width: Number(event.target.value) })} />
        </label>
        <label>{t("video_thumbnails.height")}
          <StudioInput type="number" min={0} max={2160} value={config.height} onChange={(event) => onChange({ height: Number(event.target.value) })} />
        </label>
        <label>{t("video_thumbnails.mode")}
          <StudioSelect value={config.mode} onChange={(selectedValue) => onChange({ mode: selectedValue })}
            options={[
              { value: "fit", label: t("video_thumbnails.mode_fit") },
              { value: "focus", label: t("video_thumbnails.mode_focus") },
              { value: "stretch", label: t("video_thumbnails.mode_stretch") },
            ]}
          />
        </label>
      </SettingsBox>
      <SettingsBox title={t("video_thumbnails.poster")} icon="image">
        <label>{t("video_thumbnails.poster_type")}
          <StudioSelect value={config.poster_format} onChange={(selectedValue) => onChange({ poster_format: selectedValue })}
            options={[
              { value: "jpeg", label: "JPEG" },
              { value: "png", label: "PNG" },
              { value: "webp", label: "WebP" },
              { value: "auto", label: t("thumbnails.format_auto") },
            ]}
          />
        </label>
        <label>{t("video_thumbnails.poster_time")}
          <StudioInput type="number" min={0} step="0.1" value={config.frame_time} onChange={(event) => onChange({ frame_time: Number(event.target.value) })} />
        </label>
      </SettingsBox>
    </div>
  );
}

function VariantPanel({ variant, index, count, base, onChange, onMove, onRemove }: {
  variant: VideoVariantRow;
  index: number;
  count: number;
  base: VideoConfigRow;
  onChange: Patch<VideoVariantRow>;
  onMove: (direction: number) => void;
  onRemove: () => void;
}) {
  const t = useT();
  return (
    <div className="thumbnail-media-settings">
      <VariantHeader media={variant.media} index={index} count={count}
        onMedia={(media) => onChange({ media })} onMove={onMove} onRemove={onRemove} />
      <SettingsBox title={t("video_thumbnails.size")} icon="aspect_ratio">
        <label>{t("video_thumbnails.width")}
          <StudioInput type="number" min={1} max={3840} value={variant.width} onChange={(event) => onChange({ width: Number(event.target.value) })} />
        </label>
        <label>{t("video_thumbnails.height")}
          <StudioInput type="number" min={1} max={2160} value={variant.height} onChange={(event) => onChange({ height: Number(event.target.value) })} />
        </label>
        <label>{t("video_thumbnails.output_format")}
          <StudioSelect value={variant.format ?? ""} onChange={(selectedValue) => onChange({ format: selectedValue || undefined })}
            options={[
              { value: "", label: t("video_thumbnails.inherit_format", { format: base.format }) },
              { value: "mp4", label: "MP4" },
              { value: "webm", label: "WebM" },
            ]}
          />
        </label>
        <label>{t("video_thumbnails.quality")}
          <StudioInput type="number" min={1} max={100} value={variant.quality || ""} placeholder={String(base.quality)}
            onChange={(event) => onChange({ quality: Number(event.target.value) || undefined })} />
        </label>
      </SettingsBox>
      <SettingsBox title={t("video_thumbnails.poster")} icon="image">
        <label>{t("video_thumbnails.poster_time")}
          <StudioInput type="number" min={0} step="0.1" value={variant.frame_time ?? ""} placeholder={String(base.frame_time)}
            onChange={(event) => onChange({ frame_time: event.target.value === "" ? undefined : Number(event.target.value) })} />
        </label>
      </SettingsBox>
    </div>
  );
}
