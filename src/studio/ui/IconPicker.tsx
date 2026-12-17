// IconPicker: choose a display icon (Material Symbols name) for a
// class. Curated categories give a quick start; the search covers the
// whole bundled icon font (every name renders), loaded on first open.
import { useEffect, useMemo, useRef, useState } from "react";

import { useT } from "../i18n";
import { Icon } from "./Icon";
import { StudioSearchInput } from "./StudioFormElements";

export const ICON_CATEGORIES: { key: string; icons: readonly string[] }[] = [
  { key: "general", icons: [
    "category", "label", "sell", "bookmark", "star", "favorite", "flag", "push_pin", "info", "help",
    "lightbulb", "extension", "widgets", "apps", "dashboard", "inventory_2", "description", "article",
    "list_alt", "checklist", "task_alt", "verified", "new_releases", "workspace_premium", "diamond",
  ] },
  { key: "commerce", icons: [
    "shopping_cart", "shopping_bag", "storefront", "store", "local_offer", "payments", "credit_card",
    "receipt_long", "euro", "attach_money", "savings", "account_balance", "redeem", "loyalty", "inventory",
    "package_2", "local_shipping", "barcode", "qr_code", "price_change", "percent", "request_quote", "wallet",
  ] },
  { key: "people", icons: [
    "person", "group", "groups", "badge", "contacts", "contact_page", "account_circle", "supervisor_account",
    "engineering", "school", "work", "business_center", "handshake", "diversity_3", "face", "support_agent",
    "person_pin", "family_restroom", "child_care", "pets",
  ] },
  { key: "places", icons: [
    "location_on", "map", "place", "home", "apartment", "business", "domain", "hotel", "restaurant",
    "local_cafe", "park", "landscape", "terrain", "hiking", "beach_access", "flight", "train",
    "directions_car", "directions_bike", "public", "language", "travel_explore", "explore", "signpost",
  ] },
  { key: "media", icons: [
    "image", "photo_library", "photo_camera", "movie", "videocam", "music_note", "headphones", "mic",
    "podcasts", "library_music", "collections", "palette", "brush", "draw", "format_paint", "auto_stories",
    "menu_book", "newspaper", "feed", "rss_feed", "slideshow", "smart_display", "live_tv", "campaign",
  ] },
  { key: "communication", icons: [
    "mail", "chat", "forum", "sms", "call", "phone", "contact_mail", "alternate_email", "notifications",
    "send", "share", "comment", "reviews", "thumb_up", "announcement", "question_answer", "support",
    "inbox", "drafts", "outgoing_mail",
  ] },
  { key: "time", icons: [
    "event", "calendar_month", "calendar_today", "schedule", "alarm", "timer", "history", "update",
    "hourglass_empty", "date_range", "event_available", "today", "pending_actions", "more_time",
  ] },
  { key: "documents", icons: [
    "folder", "folder_open", "attach_file", "picture_as_pdf", "note", "sticky_note_2", "assignment",
    "contract", "receipt", "request_page", "summarize", "topic", "file_present", "text_snippet", "quiz",
    "gavel", "policy", "fact_check", "library_books", "inventory",
  ] },
  { key: "tech", icons: [
    "code", "terminal", "data_object", "database", "storage", "cloud", "dns", "api", "memory", "devices",
    "smartphone", "computer", "laptop", "router", "wifi", "bug_report", "build", "settings", "tune",
    "integration_instructions", "webhook", "hub", "lan", "security", "key",
  ] },
  { key: "leisure", icons: [
    "eco", "forest", "local_florist", "water_drop", "wb_sunny", "ac_unit", "bolt", "recycling",
    "energy_savings_leaf", "sports_soccer", "fitness_center", "sports_esports", "celebration", "cake",
    "local_dining", "coffee", "wine_bar", "health_and_safety", "medical_services", "spa",
  ] },
];

const SEARCH_LIMIT = 240;

export function IconPicker({
  value,
  onChange,
  disabled,
}: {
  value?: string;
  onChange: (icon: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ICON_CATEGORIES[0].key);
  const [allNames, setAllNames] = useState<readonly string[] | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    // The full name list (~4300 icons) loads with the first opening.
    if (!allNames) {
      void import("./materialSymbolNames").then((module) => setAllNames(module.MATERIAL_SYMBOL_NAMES));
    }
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, allNames]);

  const current = value ?? "";
  const term = query.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const results = useMemo(() => {
    if (!term) return null;
    const source = allNames ?? ICON_CATEGORIES.flatMap((item) => item.icons);
    // Names starting with the term first, then the other matches.
    const starts = source.filter((name) => name.startsWith(term));
    const contains = source.filter((name) => !name.startsWith(term) && name.includes(term));
    return [...new Set([...starts, ...contains])];
  }, [term, allNames]);
  const shown = results ? results.slice(0, SEARCH_LIMIT) : ICON_CATEGORIES.find((item) => item.key === category)?.icons ?? [];

  const choose = (name: string) => {
    onChange(name);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={rootRef} className="icon-picker">
      <button
        type="button"
        className="icon-picker-preview"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="icon-picker-current"><Icon name={current || "category"} aria-hidden /></span>
        <span>{current || t("classes.icon_none")}</span>
        <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>
      {open && (
        <div className="icon-picker-popover" role="dialog" aria-label={t("classes.icon_pick")}>
          <StudioSearchInput
            value={query}
            placeholder={t("classes.icon_search")}
            aria-label={t("classes.icon_search")}
            clearLabel={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
          {!results && (
            <div className="icon-picker-categories" role="tablist">
              {ICON_CATEGORIES.map((item) => (
                <button key={item.key} type="button" role="tab" aria-selected={category === item.key}
                  className={category === item.key ? "is-active" : undefined}
                  onClick={() => setCategory(item.key)}>
                  {t(`classes.icon_category_${item.key}`)}
                </button>
              ))}
            </div>
          )}
          <div className="icon-picker-grid" onMouseLeave={() => setHovered(null)}>
            {shown.map((name) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                className={name === current ? "active" : ""}
                onMouseEnter={() => setHovered(name)}
                onFocus={() => setHovered(name)}
                onClick={() => choose(name)}
              >
                <Icon name={name} aria-hidden />
              </button>
            ))}
            {results && results.length === 0 && <p className="icon-picker-empty">{t("classes.icon_no_results")}</p>}
          </div>
          <div className="icon-picker-footer">
            <span className="icon-picker-name">
              {results
                ? results.length > SEARCH_LIMIT
                  ? t("classes.icon_more_results", { shown: SEARCH_LIMIT, total: results.length })
                  : t("classes.icon_results", { total: results.length })
                : hovered ?? current}
              {results && hovered && <> · <code>{hovered}</code></>}
            </span>
            {current && (
              <button type="button" className="icon-picker-clear" onClick={() => choose("")}>
                <Icon name="close" aria-hidden /> {t("classes.icon_none")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
