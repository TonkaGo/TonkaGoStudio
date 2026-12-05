// Global search modal (ReferenceCMS-style quick search): debounced term
// search across documents, assets and objects; a hit opens its tab.
import { useEffect, useRef, useState } from "react";

import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../tabs/messages";

interface Props {
  open: boolean;
  onClose: () => void;
}

const KIND_LABELS: Record<QuickSearchHit["kind"], string> = {
  document: "Dokument",
  asset: "Asset",
  object: "Objekt",
};

export function SearchModal({ open, onClose }: Props) {
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<QuickSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const openTab = useOpenTab();

  useEffect(() => {
    if (open) {
      setTerm("");
      setHits([]);
      setError(null);
      // Focus the input on the next tick (the modal just mounted).
      window.setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Debounced search (ReferenceCMS uses ~500 ms in the All-tab).
  useEffect(() => {
    if (!open || term.trim().length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => {
      void quickSearch(term.trim())
        .then((results) => {
          setHits(results);
          setError(null);
        })
        .catch((err) => setError(messageOf(err)))
        .finally(() => setLoading(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [term, open]);

  if (!open) {
    return null;
  }

  const openHit = (hit: QuickSearchHit) => {
    const titles: Record<QuickSearchHit["kind"], string> = {
      document: "Seite",
      asset: "Asset",
      object: "Objekt",
    };
    openTab({ kind: hit.kind, title: `${titles[hit.kind]} ${hit.id}`, ref: hit.id });
    onClose();
  };

  return (
    <div
      className="search-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="search-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Globale Suche"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          type="search"
          className="search-modal-input"
          placeholder="Dokumente, Assets und Objekte durchsuchen … (mind. 2 Zeichen)"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              onClose();
            }
          }}
        />
        {error && <p role="alert">{error}</p>}
        {loading && <p className="hint">Suche …</p>}
        {!loading && term.trim().length >= 2 && hits.length === 0 && !error && (
          <p className="hint">Keine Treffer.</p>
        )}
        <ul className="search-modal-results">
          {hits.map((hit) => (
            <li key={`${hit.kind}:${hit.id}`}>
              <button type="button" className="search-hit" onClick={() => openHit(hit)}>
                <span className="search-hit-kind">{KIND_LABELS[hit.kind]}</span>
                <span className="search-hit-path">{hit.path}</span>
                {hit.title && hit.title !== hit.path && <span className="tree-hint"> · {hit.title}</span>}
                {hit.published && <span className="tree-published">●</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
