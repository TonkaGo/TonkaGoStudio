// Shared types of the iframe layout editor (bricks, areas, editor handle).
import type { ElementSelectorKind } from "../../ui/ElementSelector";
import type { LinkValues } from "./LinkEditModal";
import type { NumericDateKind } from "./editableNumericDate";

export interface BrickInstance {
  id: string;
  type: string;
  data: Record<string, unknown>;
  visible_from?: string;
  visible_until?: string;
}

// BrickField mirrors the manifest field of a brick extension.
export interface BrickField {
  name: string;
  label?: string;
  type: string;
  options?: { value: string; label: string }[];
  toolbar?: unknown;
  allowed?: ElementSelectorKind[];
  allowed_asset_types?: string[];
  allowed_document_types?: string[];
  allowed_object_types?: string[];
  allowed_classes?: string[];
  /** "select": a list with all objects of allowed_classes. */
  display?: string;
  max_items?: number;
}

// BrickTypeView is one registered brick type as served by GET /bricks.
export interface BrickTypeView {
  key: string;
  label: string;
  description?: string;
  // Material Symbols name from brick.json; the palette falls back to a
  // built-in icon per well-known key.
  icon?: string;
  // Palette group from brick.json (text, media, layout, navigation, …).
  category?: string;
  fields: BrickField[];
  settings?: BrickField[];
}

// AreaRule is the template configuration of one area
// ({{ .Doc.Editable.Area "x" (dict "allowed" … "limit" …) }}), read
// from the rendered data-area-* attributes.
export interface AreaRule {
  allowed: string[] | null;
  limit: number;
  label: string;
  /** Brick key of a fixed place ({{ .Doc.Editable.AreaBrick "x" "key" }}). */
  fixed: string | null;
}

export interface IframeLayoutEditorHandle {
  qualityDocument: () => Document | null;
  addBrick: (area: string, type: string) => boolean;
  validateEditables: (publish: boolean) => string | null;
  numericDefaults: () => { name: string; type: NumericDateKind; data: { value: number | string | null } }[];
  setEditablesVisible: (visible: boolean) => void;
  refreshEditable: (name: string, brickId?: string) => Promise<void>;
}

export interface LinkEditState {
  values: LinkValues;
  apply: (next: LinkValues) => void;
}

export interface ImageEditState {
  assetId: number;
  /** Thumbnail config of the editable ("" = original file). */
  thumbnail: string;
  mode: "crop" | "hotspots";
  data: Record<string, unknown>;
  apply: (patch: Record<string, unknown>) => void;
}
