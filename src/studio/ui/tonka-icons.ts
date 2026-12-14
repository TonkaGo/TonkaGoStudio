import { t } from "../i18n";
export interface TonkaIconDef {
  ligature: string;
}

export const tonkaIcons: Record<string, TonkaIconDef> = {
  pencil: { ligature: "edit" },
  "folder-open": { ligature: "folder_open" },
  add: { ligature: "add" },
  settings: { ligature: "settings" },
  "move-up": { ligature: "arrow_upward" },
  "move-down": { ligature: "arrow_downward" },
  cut: { ligature: "content_cut" },
  copy: { ligature: "content_copy" },
  close: { ligature: "close" },
  drag: { ligature: "drag_indicator" },
  menu: { ligature: "more_vert" },
  more_vert: { ligature: "more_vert" },
  more_horiz: { ligature: "more_vert" },
  crop: { ligature: "crop" },
  marker: { ligature: "location_on" },
  open: { ligature: "open_in_new" },
  tree: { ligature: "account_tree" },
  search: { ligature: "search" },
  upload: { ligature: "upload" },
  delete: { ligature: "delete" },
};

export function getTonkaIcon(name: string): string {
  // Unknown names fall back to the name itself (rendered as text by
  // the icon font) instead of throwing: one bad icon name must never
  // abort an editor branch (the image menu died on "more_horiz").
  return tonkaIcons[name]?.ligature ?? name;
}

export function getAvailableIcons(): string[] {
  return Object.keys(tonkaIcons);
}

export function registerTonkaIcon(name: string, icon: TonkaIconDef): void {
  if (!name || !icon.ligature) throw new Error(t("common.icon_invalid"));
  tonkaIcons[name] = icon;
}
