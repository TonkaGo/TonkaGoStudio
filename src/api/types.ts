// Domain types of the studio API (mirrors openapi/admin-v1.yaml; the
// generated schema.d.ts stays authoritative once codegen is wired).

import type { StudioStylesConfig } from "../studio/ui/studioStyles";

export interface User {
  id: number;
  username: string;
  email: string;
  display_name: string;
  language: string;
  is_admin: boolean;
  active: boolean;
  // Default studio area ('content' | 'admin'); admins may switch.
  perspective?: string;
  // Pinned studio rail keys in display order (per user).
  rail_pinned?: string[];
  // Email-code second factor enabled for this user.
  twofa_email_enabled?: boolean;
  open_tabs?: { kind: string; ref: number | string; title: string }[];
  active_tab?: string;
  persist_tabs?: boolean;
  // Hash of the profile picture; empty without one.
  avatar?: string;
  // Password login disabled for this user (SSO/passkey only).
  password_login_disabled?: boolean;
}

// LoginOptions describes the enabled login methods (GET
// /auth/login-options); configuration only, never account data.
export interface LoginOptions {
  oidc_enabled: boolean;
  oidc_provider: string;
  password_enabled: boolean;
  passkeys_enabled: boolean;
  passkey_passwordless: boolean;
  /** Colour styles of the installation; an older core omits them. */
  studio_styles?: StudioStylesConfig;
  // Shipped password policy mirrored from the server so the
  // strength meter matches the enforced rules exactly.
  password_policy: {
    min_length: number;
    require_symbol: boolean;
    min_strength: number;
    max_score: number;
  };
}

// TwoFactorRequired is the pending-login payload (password verified,
// second factor outstanding).
export interface TwoFactorRequired {
  status: "two_factor_required";
  methods: string[];
  email_hint: string;
}

// PasskeyInfo is one registered credential in the profile UI.
export interface PasskeyInfo {
  id: string;
  name: string;
  transports?: string[];
  created_at: string;
  last_used_at?: string;
}

export interface SessionResponse {
  user: User;
  // Global permissions granted to the session user (catalog keys).
  permissions?: string[];
  csrf_token: string;
}

export interface ClassDefinition {
  name?: string;
  allow_inheritance?: boolean;
  fields: ClassField[];
  layout?: ClassLayoutNode[];
}

export interface ClassField {
  name: string;
  type: string;
  required?: boolean;
  locked?: boolean;
  localized?: boolean;
  options?: string[];
  options_provider?: string;
  allowed_classes?: string[];
  allowed?: string[];
  allowed_asset_types?: string[];
  allowed_document_types?: string[];
  title?: string;
  title_key?: string;
  tooltip?: string;
  tooltip_key?: string;
  width?: string;
  max_items?: number;
  min?: number;
  max?: number;
  min_length?: number;
  max_length?: number;
  pattern?: string;
  completeness?: boolean;
}

export interface LanguageCompleteness {
  /** Empty for classes without localized counted fields. */
  language: string;
  filled: number;
  total: number;
  percent: number;
  missing: string[];
  invalid: string[];
}

export interface ClassLayoutNode {
  type:
    | "field"
    | "tabs"
    | "tab"
    | "panel"
    | "group"
    | "localizedfields"
    | "heading"
    | "note"
    | "separator";
  field?: string;
  title?: string;
  title_key?: string;
  tooltip?: string;
  tooltip_key?: string;
  children?: ClassLayoutNode[];
}

export interface Class {
  id: number;
  key?: string;
  name: string;
  group_name?: string;
  icon?: string;
  definition: ClassDefinition;
  created_at: string;
  updated_at: string;
}

export type ObjectKind = "folder" | "object";

export interface ObjectNode {
  id: number;
  parent_id: number | null;
  key: string;
  path: string;
  type: "folder" | "object";
  class_id: number | null;
  class_name: string | null;
  class_key?: string | null;
  inherit_parent?: boolean;
  // child_count comes with the tree list endpoints (0 for single Get).
  child_count?: number;
  published: boolean;
  locked: boolean;
  data?: unknown;
  sort_index?: number;
  updated_at: string;
}

export interface Version {
  number: number;
  kind: "save" | "publish" | "unpublish";
  note: string | null;
  restored_from: number | null;
  schema_version: number;
  pinned: boolean;
  created_at: string;
  user_id: number | null;
  actor_kind: "system" | null;
}

export interface ObjectDetail {
  object: ObjectNode;
  class_name: string | null;
  class_definition: ClassDefinition | null;
  inheritance?: {
    overrides: Record<string, unknown>;
    effective_data: Record<string, unknown>;
    parent_data: Record<string, unknown>;
    origins: Record<string, { object_id?: number; languages?: Record<string, number> }>;
    base_version: number;
  };
  completeness?: LanguageCompleteness[] | null;
  /** The newest saved state; object.data is the published one. */
  working_data?: Record<string, unknown>;
  versions: Version[];
}

export interface VersionResult {
  version: number;
  skipped_duplicate: boolean;
}
