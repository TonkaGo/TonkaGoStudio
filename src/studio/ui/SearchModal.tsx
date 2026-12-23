// Global search modal (Ctrl+K, command-palette style): matching
// administration pages appear instantly on top, then the debounced
// term search across documents, assets and objects. Arrow keys move
// the highlight, Enter opens it; a hit opens its tab.
import { useT } from "../i18n";
import { StudioSearchInput } from "./StudioFormElements";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { getDashboard } from "../../api/dashboard";
import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useAuthStore } from "../auth/authStore";
import { useRailPins } from "../railPins";
import { ADMIN_RAIL_SPECS } from "../PluginRail";
import { useOpenTab } from "../workspace/tabRoutes";
import type { TabKind } from "../workspace/tabsStore";
import { messageOf } from "../shared/messages";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

interface Props {
  open: boolean;
  onClose: () => void;
}

const KIND_ICONS: Record<QuickSearchHit["kind"], string> = {
  document: "description",
  asset: "inventory_2",
  object: "category",
};

type Entry =
  | { type: "admin"; kind: string; label: string; icon: string }
  | { type: "hit"; hit: QuickSearchHit };

export function SearchModal({ open, onClose }: Props) {
  const t = useT();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const pinned = useRailPins(state => state.pinned);
  const [term, setTerm] = useState("");
  const [recent, setRecent] = useState<QuickSearchHit[]>([]);
  const userID = useAuthStore(state => state.user?.id);
  const [hits, setHits] = useState<QuickSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const openTab = useOpenTab();

  useEffect(() => {
    if (open) {
      setTerm("");
      setHits([]);
      setError(null);
      setHighlight(0);
    }
  }, [open]);

  useEffect(() => {
    setRecent([]);
    if (term.trim()) return;
    if (!open || !userID) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void getDashboard().then(({ recent }) => {
        if (active) setRecent((recent ?? []).slice(0, 5).map(({ kind, id, path, published }) => ({ kind, id, path, published })));
      }).catch(() => undefined);
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, userID, term]);

  // Debounced search (editor uses ~500 ms in the All-tab).
  useEffect(() => {
    if (!open || term.trim().length < 2) {
      setError(null);
      setHits([]);
      setLoading(false);
      return;
    }
    let active = true;
    setHits([]);
    setError(null);
    setLoading(true);
    const timer = window.setTimeout(() => {
      void quickSearch(term.trim())
        .then((results) => {
          if (!active) return;
          setHits(results);
          setError(null);
        })
        .catch(err => { if (active) setError(messageOf(err)); })
        .finally(() => { if (active) setLoading(false); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [term, open, userID]);

  const adminMatches = useMemo(() => {
    const needle = term.trim().toLowerCase();
    const priority = (kind: string) => pinned.indexOf("admin:" + kind);
    return ADMIN_RAIL_SPECS
      .filter((spec) => spec.permission === "" || hasPermission(spec.permission))
      .map((spec) => ({ type: "admin" as const, kind: spec.kind, label: t(spec.labelKey), icon: spec.icon }))
      .filter(entry => needle ? entry.label.toLowerCase().includes(needle) : priority(entry.kind) >= 0)
      .sort((a, b) => needle ? 0 : priority(a.kind) - priority(b.kind))
      .slice(0, 6);
  }, [term, t, hasPermission, pinned]);

  const entries: Entry[] = [...adminMatches, ...(term.trim() ? hits : recent).map((hit) => ({ type: "hit" as const, hit }))];

  useEffect(() => {
    setHighlight(0);
  }, [term, hits.length]);

  if (!open) {
    return null;
  }

  const kindLabel = (kind: QuickSearchHit["kind"]) => t(`common.kind_${kind}`);

  const openEntry = (entry: Entry) => {
    if (entry.type === "admin") {
      openTab({ kind: entry.kind as TabKind, title: entry.label, ref: entry.kind === "fieldcollections" || entry.kind === "selectoptions" ? "" : 0 });
    } else {
      openTab({ kind: entry.hit.kind, title: `${kindLabel(entry.hit.kind)} ${entry.hit.id}`, ref: entry.hit.id });
    }
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (entries.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((current) => (current + 1) % entries.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((current) => (current - 1 + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      openEntry(entries[Math.min(highlight, entries.length - 1)]);
    }
  };

  return (
    <Modal title={t("search.title")} onClose={onClose}>
      <div onKeyDown={onKeyDown}>
        <StudioSearchInput
          autoFocus
          data-modal-autofocus
          className="search-modal-input"
          placeholder={t("search.placeholder_long")}
          aria-label={t("search.placeholder_long")}
          clearLabel={t("search.placeholder_long")}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        {adminMatches.length > 0 && <p className="search-modal-section">{t("layout.administration")}</p>}
        <ul className="search-modal-results" role="listbox" aria-label={t("search.title")}>
          {entries.map((entry, index) => {
            const isHighlighted = index === highlight;
            const firstHit = entry.type === "hit" && index === adminMatches.length;
            return (
              <li key={entry.type === "admin" ? `admin:${entry.kind}` : `${entry.hit.kind}:${entry.hit.id}`} role="option" aria-selected={isHighlighted}>
                {firstHit && (adminMatches.length > 0 || !term.trim()) && <p className="search-modal-section">{t(term.trim() ? "search.content" : "dashboard.recent")}</p>}
                <button
                  type="button"
                  className={`search-hit${isHighlighted ? " is-highlighted" : ""}`}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => openEntry(entry)}
                >
                  {entry.type === "admin" ? (
                    <>
                      <Icon name={entry.icon} aria-hidden />
                      <span className="search-hit-path">{entry.label}</span>
                      <span className="studio-pill">{t("layout.administration")}</span>
                    </>
                  ) : (
                    <>
                      <Icon name={KIND_ICONS[entry.hit.kind]} aria-hidden />
                      <span className="search-hit-path">{entry.hit.path}</span>
                      {entry.hit.title && entry.hit.title !== entry.hit.path && <span className="tree-hint"> · {entry.hit.title}</span>}
                      {entry.hit.published && <span className="tree-published">●</span>}
                      <span className="studio-pill">{kindLabel(entry.hit.kind)}</span>
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {loading && <p className="hint">{t("search.in_progress")}</p>}
        {!loading && term.trim().length >= 2 && entries.length === 0 && !error && (
          <div className="studio-empty">
            <Icon name="search_off" aria-hidden />
            <p>{t("search.no_results")}</p>
          </div>
        )}
        <p className="search-modal-keys">
          <kbd>↑</kbd><kbd>↓</kbd> {t("search.keys_move")} · <kbd>Enter</kbd> {t("search.keys_open")} · <kbd>Esc</kbd> {t("search.keys_close")}
        </p>
      </div>
    </Modal>
  );
}
