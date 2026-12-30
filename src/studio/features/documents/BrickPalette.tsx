// Palette with the bricks that fit the selected area.
import { useState } from "react";

import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { SidebarGroup } from "../../ui/SettingsSidebar";
import { StudioField, StudioSearchInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import type { AreaRule, BrickTypeView } from "./IframeLayoutEditor";

// Icon per brick key (bricks carry no icon of their own); unknown
// project bricks fall back to a neutral block symbol.
const BRICK_ICONS: Record<string, string> = {
  button: "smart_button",
  gallery: "photo_library",
  grid: "grid_view",
  headline: "title",
  image: "image",
  link: "link",
  slider: "view_carousel",
  text: "notes",
  richtext: "article",
  wysiwyg: "edit_note",
  video: "movie",
};

const KNOWN_BRICK_CATEGORIES = ["text", "media", "layout", "navigation", "form", "commerce"];

function brickIcon(key: string): string {
  return BRICK_ICONS[key] ?? BRICK_ICONS[key.split(/[/_-]/).pop() ?? ""] ?? "widgets";
}

export function BrickPalette({
  areas,
  selectedArea,
  rule,
  placed,
  brickTypes: allBrickTypes,
  onAreaChange,
  onAdd,
}: {
  areas: string[];
  selectedArea: string;
  rule?: AreaRule;
  placed: number;
  brickTypes: BrickTypeView[];
  onAreaChange: (area: string) => void;
  onAdd: (key: string) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  // The template decides which bricks an area takes and how many.
  const brickTypes = rule?.allowed ? allBrickTypes.filter((brick) => rule.allowed?.includes(brick.key)) : allBrickTypes;
  const full = !!rule && rule.limit > 0 && placed >= rule.limit;
  const visible = needle
    ? brickTypes.filter((brick) => `${brick.label} ${brick.key} ${brick.description ?? ""}`.toLowerCase().includes(needle))
    : brickTypes;
  // Group by brick.json category in first-seen order; bricks without
  // one share a trailing group.
  const groups: { category: string; bricks: BrickTypeView[] }[] = [];
  for (const brick of visible) {
    const category = brick.category?.trim() ?? "";
    let group = groups.find((entry) => entry.category === category);
    if (!group) {
      group = { category, bricks: [] };
      groups.push(group);
    }
    group.bricks.push(brick);
  }
  groups.sort((a, b) => Number(a.category === "") - Number(b.category === ""));
  const categoryLabel = (category: string) => {
    if (!category) return t("documents.brick_category_other");
    if (KNOWN_BRICK_CATEGORIES.includes(category)) return t(`documents.brick_category_${category}`);
    return category.charAt(0).toUpperCase() + category.slice(1);
  };
  const renderItem = (brick: BrickTypeView) => (
    <button
      key={brick.key}
      type="button"
      className="brick-palette-item"
      draggable={!full}
      disabled={full}
      title={brick.description || brick.label}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/tonkago-brick-type", brick.key);
        event.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => onAdd(brick.key)}
    >
      <span className="brick-palette-icon"><Icon name={brick.icon || brickIcon(brick.key)} aria-hidden /></span>
      <span className="brick-palette-text">
        <strong>{brick.label || brick.key}</strong>
        {brick.description && <small>{brick.description}</small>}
      </span>
      <Icon name="drag_indicator" className="brick-palette-grip" aria-hidden />
    </button>
  );
  return (
    <>
      <SidebarGroup>
        <StudioField label={t("documents.target_area")}>
          <StudioSelect value={selectedArea} options={areas.map((area) => ({ value: area, label: area }))} onChange={onAreaChange} />
          {rule && rule.limit > 0 && <p className="hint">{t("documents.area_limit_hint", { placed: String(placed), limit: String(rule.limit) })}</p>}
        </StudioField>
        {brickTypes.length > 6 && (
          <StudioSearchInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </SidebarGroup>
      <SidebarGroup title={t("documents.bricks_title")} aside={<span className="studio-pill">{visible.length}</span>}>
        {brickTypes.length === 0 && <p className="hint">{t("documents.no_bricks")}</p>}
        {groups.map((group) => (
          <div key={group.category || "_"} className="brick-palette-group">
            {groups.length > 1 && <h4 className="brick-palette-group-title">{categoryLabel(group.category)}</h4>}
            <div className="brick-palette">
              {group.bricks.map((brick) => renderItem(brick))}
            </div>
          </div>
        ))}
        <p className="hint sidebar-hint"><Icon name="info" aria-hidden /> {t("documents.drop_block_hint")}</p>
      </SidebarGroup>
    </>
  );
}
