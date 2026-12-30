// Settings of a document as the editor holds them.

// Link target modes of a link document (editor-style): external URL,
// mailto: address or an internal reference to a document/asset by ID —
// internal targets resolve at read time so moves keep URLs alive.
export type LinkMode = "url" | "mailto" | "document" | "asset";

export const DEFAULT_TEMPLATE = "site/documents/default.html";

// DocumentSettings is the settings form state of a document tab (SEO,
// Navigation, Template, the link target of link documents and the mail
// envelope of email documents).
export interface DocumentSettings {
  template: string;
  controller: string;
  static_enabled: boolean;
  static_lifetime_minutes: number;
  static_generated_at: string | null;
  language: string;
  seo_title: string;
  seo_description: string;
  seo_canonical: string;
  seo_robots: string;
  nav_name: string;
  nav_title: string;
  nav_hidden: boolean;
  link_target: string;
  link_document_id: number | null;
  link_asset_id: number | null;
  email_subject: string;
  email_from: string;
  email_to: string;
  email_reply_to: string;
  email_cc: string;
  email_bcc: string;
}

export const emptySettings = (template = DEFAULT_TEMPLATE): DocumentSettings => ({
  template,
  controller: "",
  static_enabled: false,
  static_lifetime_minutes: 0,
  static_generated_at: null,
  language: "de",
  seo_title: "",
  seo_description: "",
  seo_canonical: "",
  seo_robots: "",
  nav_name: "",
  nav_title: "",
  nav_hidden: false,
  link_target: "",
  link_document_id: null,
  link_asset_id: null,
  email_subject: "",
  email_from: "",
  email_to: "",
  email_reply_to: "",
  email_cc: "",
  email_bcc: "",
});
