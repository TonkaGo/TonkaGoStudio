import { ReferenceInput } from "../../ui/ReferenceInput";
import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput, StudioTextarea } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { useT } from "../../i18n";
import { useEffect, useId, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { messageOf } from "../../shared/messages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { Icon } from "../../ui/Icon";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { uiConfirmDelete } from "../../ui/dialogs";

interface ThumbnailConfigRow {
  id: number;
  name: string;
  group: string;
  description: string;
  width: number;
  height: number;
  mode: string;
  format: string;
  quality: number;
  high_resolution?: number;
  transformations?: ThumbnailTransform[];
  pipeline_only?: boolean;
  responsive?: ThumbnailResponsiveVariant[];
  preserve_color?: boolean;
  force_icc?: boolean;
  preserve_metadata?: boolean;
  use_cropbox?: boolean;
  preserve_animation?: boolean;
  downloadable?: boolean;
  rasterize_svg?: boolean;
}

interface ThumbnailResponsiveVariant {
  media: string;
  width: number;
  height: number;
  options?: ThumbnailResponsiveOptions;
}

interface ThumbnailResponsiveOptions {
  mode?: string;
  format?: string;
  quality?: number;
  high_resolution?: number;
  transformations?: ThumbnailTransform[];
  preserve_color?: boolean;
  force_icc?: boolean;
  preserve_metadata?: boolean;
  use_cropbox?: boolean;
  preserve_animation?: boolean;
  downloadable?: boolean;
  rasterize_svg?: boolean;
}

export function useGlobalThumbnailOptions(variants: ThumbnailResponsiveVariant[]): ThumbnailResponsiveVariant[] {
  return variants.map((variant) => {
    if (!variant.options) return variant;
    const options = { ...variant.options };
    delete options.format;
    delete options.quality;
    delete options.high_resolution;
    delete options.preserve_color;
    delete options.force_icc;
    delete options.preserve_metadata;
    delete options.use_cropbox;
    delete options.preserve_animation;
    delete options.downloadable;
    delete options.rasterize_svg;
    return { ...variant, options: Object.keys(options).length ? options : undefined };
  });
}

interface ThumbnailTransform {
  asset_id?: number;
  text?: string;
  size?: number;
  margin?: number;
  opacity?: number;
  position?: string;
  shadow?: boolean;
  type: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
}

const transformLabels: Record<string, string> = {
  watermark: "thumbnails.transform_watermark",
  cover: "thumbnails.transform_cover",
  resize: "thumbnails.transform_resize",
  scale_width: "thumbnails.transform_scale_width",
  scale_height: "thumbnails.transform_scale_height",
  trim: "thumbnails.transform_trim",
  sepia: "thumbnails.transform_sepia",
  grayscale: "thumbnails.transform_grayscale",
  sharpen: "thumbnails.transform_sharpen",
  contain: "thumbnails.transform_contain",
  crop: "thumbnails.transform_crop",
};

type ThumbnailAdvancedOptions = Pick<
  ThumbnailConfigRow,
  "quality" | "high_resolution" | "preserve_color" | "force_icc" | "preserve_metadata" | "use_cropbox" |
    "preserve_animation" | "downloadable" | "rasterize_svg"
>;

interface Props {
  configRef: number | string;
}

const emptyConfig = (): ThumbnailConfigRow => ({
  id: 0,
  name: "",
  group: "",
  description: "",
  width: 400,
  height: 300,
  mode: "focus",
  format: "auto",
  quality: 82,
  high_resolution: 1,
  transformations: [],
  pipeline_only: true,
  responsive: [],
  preserve_color: false,
  force_icc: false,
  preserve_metadata: false,
  use_cropbox: false,
  preserve_animation: true,
  downloadable: false,
  rasterize_svg: false,
});

export function ThumbnailsTab({ configRef }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [configs, setConfigs] = useState<ThumbnailConfigRow[]>([]);
  const [draft, setDraft] = useState<ThumbnailConfigRow>(emptyConfig);
  const [busy, setBusy] = useState(false);
  const initialId = String(configRef) === "new" ? "new" : Number(configRef) > 0 ? Number(configRef) : null;
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(initialId);
  const selected = typeof activeId === "number" ? configs.find((config) => config.id === activeId) : undefined;

  const load = () => {
    void apiJson<ThumbnailConfigRow[]>("/thumbnails")
      .then((rows) => setConfigs(rows.map(prepareThumbnailConfig)))
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(load, []);

  const patchRow = (id: number, patch: Partial<ThumbnailConfigRow>) => {
    setConfigs((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const create = async () => {
    setBusy(true);
    try {
      const response = await apiFetch("/thumbnails", { method: "POST", body: JSON.stringify(draft) }, csrfToken ?? "");
      const createdConfig = (await response.json()) as { id: number };
      useToastStore.getState().push(t("thumbnails.created", { name: draft.name }), "success");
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
    if (!selected) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/thumbnails/${selected.id}`, {
        method: "PUT",
        body: JSON.stringify({
          width: selected.width,
          group: selected.group ?? "",
          description: selected.description ?? "",
          height: selected.height,
          mode: selected.mode,
          format: selected.format,
          quality: selected.quality,
          high_resolution: selected.high_resolution ?? 1,
          transformations: selected.transformations,
          pipeline_only: selected.pipeline_only ?? false,
          responsive: useGlobalThumbnailOptions(selected.responsive ?? []),
          preserve_color: selected.preserve_color ?? false,
          force_icc: selected.force_icc ?? false,
          preserve_metadata: selected.preserve_metadata ?? false,
          use_cropbox: selected.use_cropbox ?? false,
          preserve_animation: selected.preserve_animation ?? true,
          downloadable: selected.downloadable ?? false,
          rasterize_svg: selected.rasterize_svg ?? false,
        }),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("thumbnails.saved", { name: selected.name }), "success");
      load();
      notifyTreeChanged();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) {
      return;
    }
    if (!(await uiConfirmDelete(t("thumbnails.delete_confirm", { name: selected.name })))) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/thumbnails/${selected.id}`, { method: "DELETE" }, csrfToken ?? "");
      notifyTreeChanged();
      close(selected.id);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
    }
  };

  const patchDraft = (patch: Partial<ThumbnailConfigRow>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <SettingsWorkspace
      items={configs.map((config) => ({ id: config.id, label: config.name, group: config.group ?? "", icon: <Icon name="image" aria-hidden /> }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        close(id);
        load();
      }}
      onReorder={reorder}
      onCreate={() => select("new")}
      createLabel={t("thumbnails.new")}
      onReload={() => load()}
      reloadDisabled={busy}
      emptyHint={t("thumbnails.select_hint")}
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
          <ThumbnailConfigForm config={draft} busy={busy} onChange={patchDraft} onSave={() => void create()} hideActions />
        ) : typeof active === "number" && selected ? (
          <ThumbnailConfigForm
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

function ThumbnailConfigForm({
  config,
  busy,
  onChange,
  onSave,
  saveLabel,
  hideActions,
}: {
  config: ThumbnailConfigRow;
  busy: boolean;
  onChange: (patch: Partial<ThumbnailConfigRow>) => void;
  onSave: () => void;
  saveLabel?: string;
  hideActions?: boolean;
}) {
  const t = useT();
  const responsive = config.responsive ?? [];
  const [activeMediaTab, setActiveMediaTab] = useState("standard");
  const panelId = `thumbnail-media-panel-${useId().replace(/:/g, "")}`;
  const activeMatch = activeMediaTab.match(/^variant-(\d+)$/);
  const activeVariantIndex = activeMatch ? Number(activeMatch[1]) : -1;
  const activeTabIndex = activeVariantIndex < 0 ? 0 : activeVariantIndex + 1;
  const selectedVariant = responsive[activeVariantIndex];
  const mediaTabs: SectionNavItem[] = [
    { key: "standard", label: t("thumbnails.standard"), icon: "image" },
    ...responsive.map((variant, index) => ({
      key: `variant-${index}`,
      label: responsiveVariantLabel(t, variant.media, index),
      icon: hasOwnVariantProcessing(variant) ? "tune" : variant.media.includes("900px") ? "tablet" : "smartphone",
    })),
  ];

  useEffect(() => {
    setActiveMediaTab("standard");
  }, [config.id]);
  useEffect(() => {
    if (activeVariantIndex >= responsive.length) setActiveMediaTab("standard");
  }, [activeVariantIndex, responsive.length]);

  const updateVariant = (index: number, patch: Partial<ThumbnailResponsiveVariant>) => {
    onChange({ responsive: responsive.map((variant, i) => i === index ? { ...variant, ...patch } : variant) });
  };
  const moveVariant = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= responsive.length) return;
    const variants = [...responsive];
    [variants[index], variants[target]] = [variants[target], variants[index]];
    onChange({ responsive: variants });
    if (activeMediaTab === `variant-${index}`) setActiveMediaTab(`variant-${target}`);
    else if (activeMediaTab === `variant-${target}`) setActiveMediaTab(`variant-${index}`);
  };
  const removeVariant = (index: number) => {
    onChange({ responsive: responsive.filter((_, i) => i !== index) });
    if (activeVariantIndex === index) setActiveMediaTab("standard");
    else if (activeVariantIndex > index) setActiveMediaTab(`variant-${activeVariantIndex - 1}`);
  };
  const addVariant = (media: string) => {
    if (responsive.length >= 10 || responsive.some((variant) => variant.media === media)) return;
    onChange({
      responsive: [...responsive, {
        media,
        width: config.width,
        height: config.height,
      }],
    });
    setActiveMediaTab(`variant-${responsive.length}`);
  };

  return (
    <div className="user-form thumbnail-config-form">
      <fieldset className="thumbnail-general-settings">
        <legend>{t("thumbnails.general_settings")}</legend>
        <div className="thumbnail-config-grid">
          <label>{t("common.name")}
            <StudioInput value={config.name} disabled={config.id > 0} onChange={(event) => onChange({ name: event.target.value })} />
          </label>
          <label>{t("thumbnails.group")}
            <StudioInput value={config.group ?? ""} onChange={(event) => onChange({ group: event.target.value })} />
          </label>
          <label>{t("thumbnails.output_format")}
            <StudioSelect value={config.format} onChange={(selectedValue) => onChange({ format: selectedValue })}
              options={[
                { value: "auto", label: t("thumbnails.format_auto") },
                { value: "original", label: t("thumbnails.format_original") },
                { value: "jpeg", label: "JPEG" },
                { value: "png", label: "PNG" },
                { value: "webp", label: "WebP" },
                { value: "gif", label: "GIF" },
                { value: "tiff", label: "TIFF" },
                { value: "avif", label: "AVIF" },
              ]}
            />
          </label>
        </div>
        <label>{t("thumbnails.description")}
          <StudioTextarea value={config.description ?? ""} onChange={(event) => onChange({ description: event.target.value })} />
        </label>
        <AdvancedOptionsControls value={config} onChange={onChange} />
      </fieldset>
      <fieldset className="thumbnail-responsive">
        <legend>{t("thumbnails.responsive_variants")}</legend>
        <p className="hint">
          {t("thumbnails.media_hint")}
        </p>
        <div className="thumbnail-media-tabbar">
          <SectionSubnav
            items={mediaTabs}
            activeKey={activeMediaTab}
            onSelect={setActiveMediaTab}
            ariaLabel={t("video_thumbnails.media")}
            controlsId={panelId}
            showLabels="all"
          />
          <div className="thumbnail-responsive-add">
            <span aria-hidden="true"><Icon name="add" /></span>
            <select
              aria-label={t("thumbnails.add_variant")}
              value=""
              disabled={responsive.length >= 10}
              onChange={(event) => {
                const preset = event.target.value;
                if (preset === "mobile") addVariant("(max-width: 600px)");
                if (preset === "tablet") addVariant("(max-width: 900px)");
                if (preset === "custom") {
                  let breakpoint = 480;
                  while (responsive.some((variant) => variant.media === `(max-width: ${breakpoint}px)`)) {
                    breakpoint += 100;
                  }
                  addVariant(`(max-width: ${breakpoint}px)`);
                }
              }}
            >
              <option value="">{t("thumbnails.media_new")}</option>
              <option value="mobile" disabled={responsive.some((variant) => variant.media === "(max-width: 600px)")}>{t("thumbnails.preset_mobile")}</option>
              <option value="tablet" disabled={responsive.some((variant) => variant.media === "(max-width: 900px)")}>{t("thumbnails.preset_tablet")}</option>
              <option value="custom">{t("thumbnails.custom")}</option>
            </select>
            <span className="thumbnail-responsive-count">{responsive.length}/10</span>
          </div>
        </div>
        <div
          id={panelId}
          className="thumbnail-media-tabpanel"
          role="tabpanel"
          aria-labelledby={`${panelId}-tab-${activeTabIndex}`}
          tabIndex={0}
        >
          {selectedVariant ? (
            <ResponsiveVariantPanel
              variant={selectedVariant}
              index={activeVariantIndex}
              count={responsive.length}
              config={config}
              onChange={(patch) => updateVariant(activeVariantIndex, patch)}
              onToggle={(enabled) => onChange(setVariantProcessing(config, activeVariantIndex, enabled))}
              onMove={(direction) => moveVariant(activeVariantIndex, direction)}
              onRemove={() => removeVariant(activeVariantIndex)}
            />
          ) : (
            <ThumbnailStandardSettings config={config} onChange={onChange} />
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

function ThumbnailStandardSettings({
  config,
  onChange,
}: {
  config: ThumbnailConfigRow;
  onChange: (patch: Partial<ThumbnailConfigRow>) => void;
}) {
  return (
    <div className="thumbnail-media-settings">
      <TransformationsEditor
        transformations={config.transformations ?? []}
        width={config.width}
        height={config.height}
        onChange={(transformations) => onChange({ transformations })}
      />
    </div>
  );
}

function responsiveVariantLabel(t: (text: string, params?: Record<string, string | number>) => string, media: string, index: number): string {
  const match = media.match(/^\((max|min)-width:\s*(.+)\)$/);
  if (!match) return media.trim() || t("thumbnails.variant_number", { number: index + 1 });
  return `${match[1] === "max" ? "≤" : "≥"} ${match[2].trim()}`;
}

function scaledLegacyTransformations(config: ThumbnailConfigRow, variant: ThumbnailResponsiveVariant): ThumbnailTransform[] {
  const scaleX = variant.width / Math.max(1, config.width);
  const scaleY = variant.height / Math.max(1, config.height);
  const transformations = (config.transformations ?? []).map((step) => {
    const scaled = { ...step };
    if (["cover", "resize", "contain"].includes(step.type)) {
      scaled.width = Math.max(1, Math.floor((step.width ?? 0) * scaleX));
      scaled.height = Math.max(1, Math.floor((step.height ?? 0) * scaleY));
    } else if (step.type === "scale_width") {
      scaled.width = Math.max(1, Math.floor((step.width ?? 0) * scaleX));
    } else if (step.type === "scale_height") {
      scaled.height = Math.max(1, Math.floor((step.height ?? 0) * scaleY));
    }
    return scaled;
  });
  return transformations;
}

function legacyTransform(mode: string, width: number, height: number): ThumbnailTransform {
  const type = mode === "fit" ? "contain" : mode === "stretch" ? "resize" : "cover";
  return { type, width, height };
}

export function convertLegacyPipeline(config: ThumbnailConfigRow): Partial<ThumbnailConfigRow> {
  const base = config.transformations ?? [];
  return {
    pipeline_only: true,
    transformations: base.length ? base : [legacyTransform(config.mode, config.width, config.height)],
    responsive: (config.responsive ?? []).map((variant) => {
      const options = variant.options;
      const steps = options?.transformations;
      let transformations: ThumbnailTransform[];
      if (steps && steps.length) {
        transformations = steps;
      } else if (steps === undefined && base.length) {
        transformations = scaledLegacyTransformations(config, variant);
      } else {
        transformations = [legacyTransform(options?.mode || config.mode, variant.width, variant.height)];
      }
      return { ...variant, options: { ...options, transformations } };
    }),
  };
}

export function prepareThumbnailConfig(config: ThumbnailConfigRow): ThumbnailConfigRow {
  const prepared = config.pipeline_only ? config : { ...config, ...convertLegacyPipeline(config) };
  return { ...prepared, responsive: useGlobalThumbnailOptions(prepared.responsive ?? []) };
}

function createResponsiveOptions(config: ThumbnailConfigRow): ThumbnailResponsiveOptions {
  return { transformations: (config.transformations ?? []).map((step) => ({ ...step })) };
}

export function setVariantProcessing(config: ThumbnailConfigRow, index: number, enabled: boolean): Partial<ThumbnailConfigRow> {
  const variants = config.responsive ?? [];
  return {
    responsive: variants.map((variant, i) => i !== index ? variant : {
      ...variant,
      options: enabled
        ? { ...variant.options, transformations: variant.options?.transformations ?? createResponsiveOptions(config).transformations }
        : undefined,
    }),
  };
}

function hasOwnVariantProcessing(variant: ThumbnailResponsiveVariant): boolean {
  return variant.options?.transformations !== undefined;
}

function ResponsiveVariantPanel({
  variant,
  index,
  count,
  config,
  onChange,
  onToggle,
  onMove,
  onRemove,
}: {
  variant: ThumbnailResponsiveVariant;
  index: number;
  count: number;
  config: ThumbnailConfigRow;
  onChange: (patch: Partial<ThumbnailResponsiveVariant>) => void;
  onToggle: (enabled: boolean) => void;
  onMove: (direction: number) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const options = variant.options;
  const hasOwnProcessing = hasOwnVariantProcessing(variant);
  const effectiveOptions = options ? { ...createResponsiveOptions(config), ...options } : undefined;
  const updateOptions = (patch: Partial<ThumbnailResponsiveOptions>) => {
    onChange({ options: { ...options, ...patch } });
  };

  return (
    <div className="thumbnail-variant-panel">
      <div className="thumbnail-config-grid thumbnail-breakpoint-grid">
        <label className="thumbnail-media-query">{t("video_thumbnails.media")}
          <StudioInput
            value={variant.media}
            placeholder="(max-width: 600px)"
            onChange={(event) => onChange({ media: event.target.value })}
          />
          <small>{t("thumbnails.media_syntax_hint")}</small>
        </label>
        <div className="thumbnail-variant-order">
          <span>{t("thumbnails.order")}</span>
          <StudioButton icon="arrow_upward" disabled={index === 0} onClick={() => onMove(-1)} aria-label={t("thumbnails.variant_up")} />
          <StudioButton icon="arrow_downward" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={t("thumbnails.variant_down")} />
          <button type="button" className="thumbnail-remove-button" onClick={onRemove}>{t("common.remove")}</button>
        </div>
      </div>
      <label className="thumbnail-variant-toggle">
        <StudioCheckbox
          checked={hasOwnProcessing}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <span>
          <strong>{t("thumbnails.own_processing")}</strong>
          <small>{t("thumbnails.independent_transforms")}</small>
        </span>
      </label>
      {hasOwnProcessing ? (
        <div className="thumbnail-variant-settings">
          <TransformationsEditor
            transformations={effectiveOptions?.transformations ?? []}
            width={variant.width}
            height={variant.height}
            title={t("thumbnails.variant_transforms_title")}
            onChange={(transformations) => updateOptions({ transformations })}
          />
        </div>
      ) : (
        <p className="thumbnail-inherited-note">
          <span aria-hidden="true"><Icon name="link" /></span>
          {t("thumbnails.inherit_default_transforms")}
        </p>
      )}
    </div>
  );
}

function AdvancedOptionsControls({
  value,
  onChange,
}: {
  value: ThumbnailAdvancedOptions;
  onChange: (patch: Partial<ThumbnailAdvancedOptions>) => void;
}) {
  const t = useT();
  return (
    <fieldset className="thumbnail-advanced-options">
      <legend>{t("thumbnails.advanced_options")}</legend>
      <div className="thumbnail-config-grid">
        <label>{t("thumbnails.quality")}
          <StudioInput type="number" min="1" max="100" value={value.quality}
            onChange={(event) => onChange({ quality: Number(event.target.value) })} />
        </label>
        <label>{t("thumbnails.high_resolution")}
          <StudioSelect value={String(value.high_resolution ?? 1)}
            onChange={(selectedValue) => onChange({ high_resolution: Number(selectedValue) })}
            options={[
              { value: "0.5", label: "0,5×" },
              { value: "1", label: "1×" },
              { value: "1.5", label: "1,5×" },
              { value: "2", label: "2× Retina" },
              { value: "3", label: "3×" },
            ]}
          />
        </label>
      </div>
      <div className="thumbnail-checkbox-grid">
        <label><StudioCheckbox checked={value.preserve_color ?? false}
          onChange={(event) => onChange({ preserve_color: event.target.checked, ...(event.target.checked ? { force_icc: false } : {}) })} />
          {t("thumbnails.keep_color_profile")}</label>
        <label><StudioCheckbox checked={value.force_icc ?? false}
          onChange={(event) => onChange({ force_icc: event.target.checked, ...(event.target.checked ? { preserve_color: false } : {}) })} />
          {t("thumbnails.convert_icc")}</label>
        <label><StudioCheckbox checked={value.preserve_metadata ?? false}
          onChange={(event) => onChange({ preserve_metadata: event.target.checked })} />
          {t("thumbnails.keep_metadata")}</label>
        <label><StudioCheckbox checked={value.use_cropbox ?? false}
          onChange={(event) => onChange({ use_cropbox: event.target.checked })} />
          {t("thumbnails.use_cropbox")}</label>
        <label><StudioCheckbox checked={value.preserve_animation ?? true}
          onChange={(event) => onChange({ preserve_animation: event.target.checked })} />
          {t("thumbnails.keep_gif_animation")}</label>
        <label><StudioCheckbox checked={value.downloadable ?? false}
          onChange={(event) => onChange({ downloadable: event.target.checked })} />
          {t("thumbnails.serve_download")}</label>
        <label><StudioCheckbox checked={value.rasterize_svg ?? false}
          onChange={(event) => onChange({ rasterize_svg: event.target.checked })} />
          {t("thumbnails.rasterize_svg")}</label>
      </div>
    </fieldset>
  );
}

const positions = ["top-left", "top-right", "center", "bottom-left", "bottom-right"];

export function addThumbnailStep(steps: ThumbnailTransform[], type: string, width: number, height: number): ThumbnailTransform[] {
  const last = steps[steps.length - 1];
  if (type === "watermark") {
    if (last?.type === type) return steps;
    return [...steps, { type, text: "", size: 22, opacity: 75, position: "bottom-right", margin: 24, shadow: true }];
  }
  const step = { type, width, height };
  return last?.type === "watermark" ? [...steps.slice(0, -1), step, last] : [...steps, step];
}

function WatermarkFields({ step, change }: {
  step: ThumbnailTransform;
  change: (patch: Partial<ThumbnailTransform>) => void;
}) {
  const t = useT();
  const image = step.asset_id !== undefined;
  return <>
    <label>{t("thumbnails.mark_kind")}
      <StudioSelect value={image ? "image" : "text"}
        options={[{ value: "text", label: t("thumbnails.mark_text") }, { value: "image", label: t("thumbnails.mark_image") }]}
        onChange={(kind) => change(kind === "image"
          ? { asset_id: 0, text: undefined, size: 180, shadow: false }
          : { asset_id: undefined, text: "", size: 22, shadow: true })} />
    </label>
    {image ? <div>
      <span>{t("thumbnails.mark_image")}</span>
      <ReferenceInput fixedKind="asset" ariaLabel={t("thumbnails.mark_image")}
        value={step.asset_id ? String(step.asset_id) : ""}
        onChange={(value) => change({ asset_id: Number(value) })} />
      <small>{t("thumbnails.mark_limits")}</small>
    </div> : <label>{t("thumbnails.mark_text")}
      <StudioInput value={step.text ?? ""} maxLength={128}
        onChange={(event) => change({ text: event.target.value })} />
    </label>}
    <label>{t(image ? "thumbnails.mark_width" : "thumbnails.mark_font")}
      <StudioInput type="number" min="1" max={image ? 4096 : 128} value={step.size ?? 0}
        onChange={(event) => change({ size: Number(event.target.value) })} />
    </label>
    <label>{t("thumbnails.mark_position")}
      <StudioSelect value={step.position ?? "bottom-right"}
        options={positions.map(value => ({ value, label: t(`thumbnails.mark_${value}`) }))}
        onChange={(position) => change({ position })} />
    </label>
    <label>{t("thumbnails.mark_margin")}
      <StudioInput type="number" min="0" max="2048" value={step.margin ?? 0}
        onChange={(event) => change({ margin: Number(event.target.value) })} />
    </label>
    <label>{t("thumbnails.mark_opacity")}
      <StudioInput type="number" min="1" max="100" value={step.opacity ?? 0}
        onChange={(event) => change({ opacity: Number(event.target.value) })} />
    </label>
    {!image && <div className="thumbnail-checkbox-grid">
      <label><StudioCheckbox checked={step.shadow ?? false} onChange={event => change({ shadow: event.target.checked })} />
        {t("thumbnails.mark_shadow")}</label>
    </div>}
  </>;
}


function TransformationsEditor({
  transformations,
  width,
  height,
  onChange,
  title,
}: {
  transformations: ThumbnailTransform[];
  width: number;
  height: number;
  onChange: (transformations: ThumbnailTransform[]) => void;
  title?: string;
}) {
  const t = useT();
  const changeStep = (index: number, patch: Partial<ThumbnailTransform>) => {
    onChange(transformations.map((step, i) => i === index ? { ...step, ...patch } : step));
  };
  const moveStep = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= transformations.length) return;
    const steps = [...transformations];
    [steps[index], steps[target]] = [steps[target], steps[index]];
    onChange(steps);
  };

  return (
    <fieldset className="thumbnail-transformations">
      <legend>{title ?? t("thumbnails.transformations")}</legend>
      <p className="hint">{t("thumbnails.steps_hint")}</p>
      {transformations.map((step, index) => (
        <div className="thumbnail-transform" key={index}>
          <div className="thumbnail-transform-header">
            <strong>{transformLabels[step.type] ? t(transformLabels[step.type]) : step.type}</strong>
            <StudioButton icon="arrow_upward" variant="icon-button" disabled={index === 0 || step.type === "watermark"} onClick={() => moveStep(index, -1)} title={t("thumbnails.step_up")} aria-label={t("thumbnails.step_up")} />
            <StudioButton icon="arrow_downward" variant="icon-button" disabled={index === transformations.length - 1 || transformations[index + 1]?.type === "watermark"} onClick={() => moveStep(index, 1)} title={t("thumbnails.step_down")} aria-label={t("thumbnails.step_down")} />
            <StudioButton icon="delete" className="icon-button danger" onClick={() => onChange(transformations.filter((_, i) => i !== index))} title={t("thumbnails.step_remove")} aria-label={t("thumbnails.step_remove")} />
          </div>
          {step.type === "watermark" && <WatermarkFields step={step} change={patch => changeStep(index, patch)} />}
          {["cover", "resize", "contain", "crop", "scale_width"].includes(step.type) && <label>{t("thumbnails.width")}
            <StudioInput type="number" min="1" max="8192" value={step.width ?? 0}
              onChange={(event) => changeStep(index, { width: Number(event.target.value) })} />
          </label>}
          {["cover", "resize", "contain", "crop", "scale_height"].includes(step.type) && <label>{t("thumbnails.height")}
            <StudioInput type="number" min="1" max="8192" value={step.height ?? 0}
              onChange={(event) => changeStep(index, { height: Number(event.target.value) })} />
          </label>}
          {step.type === "crop" && <>
            <label>X <StudioInput type="number" min="0" max="8192" value={step.x ?? 0}
              onChange={(event) => changeStep(index, { x: Number(event.target.value) })} /></label>
            <label>Y <StudioInput type="number" min="0" max="8192" value={step.y ?? 0}
              onChange={(event) => changeStep(index, { y: Number(event.target.value) })} /></label>
          </>}
        </div>
      ))}
      <label className="thumbnail-add-transform">{t("thumbnails.step_add")}
        <StudioSelect value="" onChange={(selectedValue) => {
          const type = selectedValue;
          if (type) onChange(addThumbnailStep(transformations, type, width, height));
        }}
          options={[
            { value: "", label: t("thumbnails.pick_transform") },
            ...Object.entries(transformLabels).filter(([key]) => key !== "watermark" || !transformations.some(step => step.type === key)).map(([type, label]) => ({ value: type, label: t(label) })),
          ]}
        />
      </label>
    </fieldset>
  );
}
