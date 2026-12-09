import { useEffect, useId, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { messageOf } from "../../shared/messages";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { Icon } from "../../ui/Icon";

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
  type: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
}

const transformLabels: Record<string, string> = {
  cover: "Cover (Fokuspunkt)",
  resize: "Resize",
  scale_width: "Scale by Width",
  scale_height: "Scale by Height",
  trim: "Trim",
  sepia: "Sepia",
  grayscale: "Grayscale",
  sharpen: "Sharpen",
  contain: "Contain",
  crop: "Crop",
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
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const forceClose = useTabsStore((state) => state.forceClose);
  const [configs, setConfigs] = useState<ThumbnailConfigRow[]>([]);
  const [draft, setDraft] = useState<ThumbnailConfigRow>(emptyConfig);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isNew = String(configRef) === "new";
  const selected = configs.find((config) => config.id === Number(configRef));

  const load = () => {
    void apiJson<ThumbnailConfigRow[]>("/thumbnails")
      .then((rows) => setConfigs(rows.map(prepareThumbnailConfig)))
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(load, []);

  const patchRow = (id: number, patch: Partial<ThumbnailConfigRow>) => {
    setConfigs((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/thumbnails", { method: "POST", body: JSON.stringify(draft) }, csrfToken ?? "");
      setNotice(`Konfiguration „${draft.name}“ angelegt.`);
      setDraft(emptyConfig());
      load();
      notifyTreeChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const update = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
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
      setNotice(`Konfiguration „${selected.name}“ gespeichert.`);
      load();
      notifyTreeChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/thumbnails/${selected.id}`, { method: "DELETE" }, csrfToken ?? "");
      notifyTreeChanged();
      openTab({ kind: "thumbnails", title: "Thumbnails", ref: 0 });
      forceClose(activeKey);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const patchDraft = (patch: Partial<ThumbnailConfigRow>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <div className="thumbnails-tab">
      <h2>{isNew ? "Neue Thumbnail-Konfiguration" : selected ? selected.name : "Thumbnail-Konfigurationen"}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      {isNew ? (
        <ThumbnailConfigForm config={draft} busy={busy} onChange={patchDraft} onSave={() => void create()} />
      ) : selected ? (
        <>
          <ThumbnailConfigForm
            config={selected}
            busy={busy}
            onChange={(patch) => patchRow(selected.id, patch)}
            onSave={() => void update()}
            saveLabel="Speichern"
          />
          <button type="button" disabled={busy} onClick={() => void remove()}>
            Löschen
          </button>
        </>
      ) : (
        <p>Wähle links eine Konfiguration aus oder lege eine neue an.</p>
      )}
    </div>
  );
}

function ThumbnailConfigForm({
  config,
  busy,
  onChange,
  onSave,
  saveLabel = "Anlegen",
}: {
  config: ThumbnailConfigRow;
  busy: boolean;
  onChange: (patch: Partial<ThumbnailConfigRow>) => void;
  onSave: () => void;
  saveLabel?: string;
}) {
  const responsive = config.responsive ?? [];
  const [activeMediaTab, setActiveMediaTab] = useState("standard");
  const panelId = `thumbnail-media-panel-${useId().replace(/:/g, "")}`;
  const activeMatch = activeMediaTab.match(/^variant-(\d+)$/);
  const activeVariantIndex = activeMatch ? Number(activeMatch[1]) : -1;
  const activeTabIndex = activeVariantIndex < 0 ? 0 : activeVariantIndex + 1;
  const selectedVariant = responsive[activeVariantIndex];
  const mediaTabs: SectionNavItem[] = [
    { key: "standard", label: "Standard", icon: "image" },
    ...responsive.map((variant, index) => ({
      key: `variant-${index}`,
      label: responsiveVariantLabel(variant.media, index),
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
        <legend>Allgemeine Einstellungen</legend>
        <div className="thumbnail-config-grid">
          <label>Name
            <input value={config.name} disabled={config.id > 0} onChange={(event) => onChange({ name: event.target.value })} />
          </label>
          <label>Gruppe
            <input value={config.group ?? ""} onChange={(event) => onChange({ group: event.target.value })} />
          </label>
          <label>Ausgabeformat
            <select value={config.format} onChange={(event) => onChange({ format: event.target.value })}>
              <option value="auto">Auto (Web-optimiert)</option>
              <option value="original">Originalformat</option>
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
              <option value="webp">WebP</option>
              <option value="gif">GIF</option>
              <option value="tiff">TIFF</option>
              <option value="avif">AVIF</option>
            </select>
          </label>
        </div>
        <label>Beschreibung
          <textarea value={config.description ?? ""} onChange={(event) => onChange({ description: event.target.value })} />
        </label>
        <AdvancedOptionsControls value={config} onChange={onChange} />
      </fieldset>
      <fieldset className="thumbnail-responsive">
        <legend>Responsive Varianten</legend>
        <p className="hint">
          Wähle eine Media Query. „Standard“ ist der Fallback; Varianten können eigene Verarbeitungseinstellungen erhalten.
        </p>
        <div className="thumbnail-media-tabbar">
          <SectionSubnav
            items={mediaTabs}
            activeKey={activeMediaTab}
            onSelect={setActiveMediaTab}
            ariaLabel="Media Queries"
            controlsId={panelId}
            showLabels="all"
          />
          <div className="thumbnail-responsive-add">
            <span aria-hidden="true"><Icon name="add" /></span>
            <select
              aria-label="Responsive Variante hinzufügen"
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
              <option value="">Neu</option>
              <option value="mobile" disabled={responsive.some((variant) => variant.media === "(max-width: 600px)")}>Smartphone · bis 600 px</option>
              <option value="tablet" disabled={responsive.some((variant) => variant.media === "(max-width: 900px)")}>Tablet · bis 900 px</option>
              <option value="custom">Benutzerdefiniert</option>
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
      <div className="actions">
        <button type="button" disabled={busy || (config.id === 0 && !config.name)} onClick={onSave}>
          {busy ? "Speichern …" : saveLabel}
        </button>
      </div>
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

function responsiveVariantLabel(media: string, index: number): string {
  const match = media.match(/^\((max|min)-width:\s*(.+)\)$/);
  if (!match) return media.trim() || `Variante ${index + 1}`;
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
  const options = variant.options;
  const hasOwnProcessing = hasOwnVariantProcessing(variant);
  const effectiveOptions = options ? { ...createResponsiveOptions(config), ...options } : undefined;
  const updateOptions = (patch: Partial<ThumbnailResponsiveOptions>) => {
    onChange({ options: { ...options, ...patch } });
  };

  return (
    <div className="thumbnail-variant-panel">
      <div className="thumbnail-config-grid thumbnail-breakpoint-grid">
        <label className="thumbnail-media-query">Media Query
          <input
            value={variant.media}
            placeholder="(max-width: 600px)"
            onChange={(event) => onChange({ media: event.target.value })}
          />
          <small>Unterstützt max-width oder min-width in px, em und rem.</small>
        </label>
        <div className="thumbnail-variant-order">
          <span>Reihenfolge</span>
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Variante nach oben"><Icon name="arrow_upward" aria-hidden /></button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Variante nach unten"><Icon name="arrow_downward" aria-hidden /></button>
          <button type="button" className="thumbnail-remove-button" onClick={onRemove}>Entfernen</button>
        </div>
      </div>
      <label className="thumbnail-variant-toggle">
        <input
          type="checkbox"
          checked={hasOwnProcessing}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <span>
          <strong>Eigene Verarbeitung für diese Variante</strong>
          <small>Transformationen unabhängig festlegen.</small>
        </span>
      </label>
      {hasOwnProcessing ? (
        <div className="thumbnail-variant-settings">
          <TransformationsEditor
            transformations={effectiveOptions?.transformations ?? []}
            width={variant.width}
            height={variant.height}
            title="Varianten-Transformationen"
            onChange={(transformations) => updateOptions({ transformations })}
          />
        </div>
      ) : (
        <p className="thumbnail-inherited-note">
          <span aria-hidden="true"><Icon name="link" /></span>
          Übernimmt die Transformationen der Standardausgabe.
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
  return (
    <fieldset className="thumbnail-advanced-options">
      <legend>Erweiterte Bildoptionen</legend>
      <div className="thumbnail-config-grid">
        <label>Qualität
          <input type="number" min="1" max="100" value={value.quality}
            onChange={(event) => onChange({ quality: Number(event.target.value) })} />
        </label>
        <label>Hohe Auflösung (Pixeldichte)
          <select value={String(value.high_resolution ?? 1)}
            onChange={(event) => onChange({ high_resolution: Number(event.target.value) })}>
            <option value="0.5">0,5×</option>
            <option value="1">1×</option>
            <option value="1.5">1,5×</option>
            <option value="2">2× Retina</option>
            <option value="3">3×</option>
          </select>
        </label>
      </div>
      <div className="thumbnail-checkbox-grid">
        <label><input type="checkbox" checked={value.preserve_color ?? false}
          onChange={(event) => onChange({ preserve_color: event.target.checked, ...(event.target.checked ? { force_icc: false } : {}) })} />
          Farbprofil beibehalten</label>
        <label><input type="checkbox" checked={value.force_icc ?? false}
          onChange={(event) => onChange({ force_icc: event.target.checked, ...(event.target.checked ? { preserve_color: false } : {}) })} />
          ICC-Profil in sRGB umwandeln</label>
        <label><input type="checkbox" checked={value.preserve_metadata ?? false}
          onChange={(event) => onChange({ preserve_metadata: event.target.checked })} />
          Metadaten beibehalten</label>
        <label><input type="checkbox" checked={value.use_cropbox ?? false}
          onChange={(event) => onChange({ use_cropbox: event.target.checked })} />
          Asset-Cropbox verwenden</label>
        <label><input type="checkbox" checked={value.preserve_animation ?? true}
          onChange={(event) => onChange({ preserve_animation: event.target.checked })} />
          GIF-Animation erhalten</label>
        <label><input type="checkbox" checked={value.downloadable ?? false}
          onChange={(event) => onChange({ downloadable: event.target.checked })} />
          Als Download ausliefern</label>
        <label><input type="checkbox" checked={value.rasterize_svg ?? false}
          onChange={(event) => onChange({ rasterize_svg: event.target.checked })} />
          Bereinigte SVGs rastern</label>
      </div>
    </fieldset>
  );
}

function TransformationsEditor({
  transformations,
  width,
  height,
  onChange,
  title = "Transformationen",
}: {
  transformations: ThumbnailTransform[];
  width: number;
  height: number;
  onChange: (transformations: ThumbnailTransform[]) => void;
  title?: string;
}) {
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
      <legend>{title}</legend>
      <p className="hint">Schritte werden von oben nach unten angewendet. Ohne Schritte bleibt bei 1× die Originalgröße erhalten.</p>
      {transformations.map((step, index) => (
        <div className="thumbnail-transform" key={index}>
          <div className="thumbnail-transform-header">
            <strong>{transformLabels[step.type] ?? step.type}</strong>
            <button type="button" disabled={index === 0} onClick={() => moveStep(index, -1)} aria-label="Transformation nach oben"><Icon name="arrow_upward" aria-hidden /></button>
            <button type="button" disabled={index === transformations.length - 1} onClick={() => moveStep(index, 1)} aria-label="Transformation nach unten"><Icon name="arrow_downward" aria-hidden /></button>
            <button type="button" onClick={() => onChange(transformations.filter((_, i) => i !== index))} aria-label="Transformation entfernen"><Icon name="close" aria-hidden /></button>
          </div>
          {["cover", "resize", "contain", "crop", "scale_width"].includes(step.type) && <label>Breite
            <input type="number" min="1" max="8192" value={step.width ?? 0}
              onChange={(event) => changeStep(index, { width: Number(event.target.value) })} />
          </label>}
          {["cover", "resize", "contain", "crop", "scale_height"].includes(step.type) && <label>Höhe
            <input type="number" min="1" max="8192" value={step.height ?? 0}
              onChange={(event) => changeStep(index, { height: Number(event.target.value) })} />
          </label>}
          {step.type === "crop" && <>
            <label>X <input type="number" min="0" max="8192" value={step.x ?? 0}
              onChange={(event) => changeStep(index, { x: Number(event.target.value) })} /></label>
            <label>Y <input type="number" min="0" max="8192" value={step.y ?? 0}
              onChange={(event) => changeStep(index, { y: Number(event.target.value) })} /></label>
          </>}
        </div>
      ))}
      <label className="thumbnail-add-transform">Transformation hinzufügen
        <select value="" onChange={(event) => {
          const type = event.target.value;
          if (type) onChange([...transformations, { type, width, height }]);
        }}>
          <option value="">Auswählen …</option>
          {Object.entries(transformLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </select>
      </label>
    </fieldset>
  );
}
