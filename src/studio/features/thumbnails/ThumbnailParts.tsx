// Shared parts of the image and video thumbnail forms, so both look
// and behave the same.
import { useRef, useState, type ReactNode } from "react";

import { useT } from "../../i18n";
import { MenuLevel } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { SectionSubnav, type SectionNavItem } from "../../ui/SectionSubnav";
import { StudioButton } from "../../ui/StudioButton";
import { StudioInput } from "../../ui/StudioFormElements";
import { useMenuNavigation } from "../../ui/useMenuNavigation";

export const MAX_VARIANTS = 10;

const presets = [
  { media: "(max-width: 600px)", label: "thumbnails.preset_mobile", icon: "smartphone" },
  { media: "(max-width: 900px)", label: "thumbnails.preset_tablet", icon: "tablet" },
  { media: "(min-width: 1200px)", label: "thumbnails.preset_desktop", icon: "desktop_windows" },
];

export function variantIcon(media: string): string {
  return presets.find((preset) => preset.media === media)?.icon ?? "smartphone";
}

export function variantLabel(t: (text: string, params?: Record<string, string | number>) => string, media: string, index: number): string {
  const match = media.match(/^\((max|min)-width:\s*(.+)\)$/);
  if (!match) return media.trim() || t("thumbnails.variant_number", { number: index + 1 });
  return `${match[1] === "max" ? "≤" : "≥"} ${match[2].trim()}`;
}

// The first free breakpoint for a variant of one's own.
export function freeBreakpoint(used: string[]): string {
  let width = 480;
  while (used.includes(`(max-width: ${width}px)`)) width += 100;
  return `(max-width: ${width}px)`;
}

// A box with a title line, its buttons at the end and the fields below.
export function SettingsBox({ title, icon, actions, children }: {
  title: string;
  icon?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="thumbnail-transform">
      <div className="thumbnail-transform-header">
        {icon && <Icon name={icon} aria-hidden />}
        <strong>{title}</strong>
        {actions}
      </div>
      {children}
    </div>
  );
}

export interface PaletteItem {
  key: string;
  label: string;
  icon: string;
  disabled?: boolean;
}

// Tiles like the brick palette: one click adds the entry.
export function AddPalette({ title, items, onAdd }: { title: string; items: PaletteItem[]; onAdd: (key: string) => void }) {
  return (
    <div className="thumbnail-palette" role="group" aria-label={title}>
      <h4 className="brick-palette-group-title">{title}</h4>
      <div className="brick-palette">
        {items.map((item) => (
          <button key={item.key} type="button" className="brick-palette-item" disabled={item.disabled} onClick={() => onAdd(item.key)}>
            <span className="brick-palette-icon"><Icon name={item.icon} aria-hidden /></span>
            <span className="brick-palette-text"><strong>{item.label}</strong></span>
            <Icon name="add" className="brick-palette-grip" aria-hidden />
          </button>
        ))}
      </div>
    </div>
  );
}

// Tabs of the standard output and its variants, with the button that adds one.
export function VariantTabs({ items, active, onSelect, panelId, used, onAdd }: {
  items: SectionNavItem[];
  active: string;
  onSelect: (key: string) => void;
  panelId: string;
  used: string[];
  onAdd: (media: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useMenuNavigation(menu, open, close);
  return (
    <div className="thumbnail-media-tabbar">
      <SectionSubnav items={items} activeKey={active} onSelect={onSelect} ariaLabel={t("video_thumbnails.media")} controlsId={panelId} showLabels="all" />
      <div className="thumbnail-responsive-add">
        <span className="thumbnail-responsive-count">{used.length}/{MAX_VARIANTS}</span>
        <div ref={menu} className="thumbnail-variant-menu">
          <StudioButton icon="add" disabled={used.length >= MAX_VARIANTS} title={t("thumbnails.add_variant")}
            aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t("thumbnails.variant")}
          </StudioButton>
          {open && <MenuLevel close={close} items={[
            ...presets.map((preset) => ({
              label: t(preset.label), icon: preset.icon, disabled: used.includes(preset.media), onClick: () => onAdd(preset.media),
            })),
            { label: t("thumbnails.custom"), icon: "tune", onClick: () => onAdd(freeBreakpoint(used)) },
          ]} />}
        </div>
      </div>
    </div>
  );
}

// Media query, order and removal of a variant.
export function VariantHeader({ media, index, count, onMedia, onMove, onRemove }: {
  media: string;
  index: number;
  count: number;
  onMedia: (media: string) => void;
  onMove: (direction: number) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const button = (icon: string, label: string, disabled: boolean, direction: number) => (
    <StudioButton icon={icon} variant="icon-button" disabled={disabled} title={t(label)} aria-label={t(label)} onClick={() => onMove(direction)} />
  );
  return (
    <SettingsBox title={variantLabel(t, media, index)} icon={variantIcon(media)} actions={<>
      {button("arrow_upward", "thumbnails.variant_up", index === 0, -1)}
      {button("arrow_downward", "thumbnails.variant_down", index === count - 1, 1)}
      <StudioButton icon="delete" className="icon-button danger" title={t("thumbnails.variant_remove")} aria-label={t("thumbnails.variant_remove")} onClick={onRemove} />
    </>}>
      <label className="thumbnail-media-query">{t("video_thumbnails.media")}
        <StudioInput value={media} placeholder="(max-width: 600px)" onChange={(event) => onMedia(event.target.value)} />
        <small>{t("thumbnails.media_syntax_hint")}</small>
      </label>
    </SettingsBox>
  );
}
