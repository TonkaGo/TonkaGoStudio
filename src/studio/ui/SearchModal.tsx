// Global search modal (editor-style quick search): debounced term
// search across documents, assets and objects; a hit opens its tab.
import { useT } from "../i18n";
import { StudioSearchInput } from "./StudioFormElements";
import { useEffect, useState } from "react";

import { quickSearch, type QuickSearchHit } from "../../api/search";
import { useOpenTab } from "../workspace/tabRoutes";
import { messageOf } from "../shared/messages";
import { Modal } from "./Modal";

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
  const t = useT();
  const [term, setTerm] = useState("");
  const [hits, setHits] = useState<QuickSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openTab = useOpenTab();

  useEffect(() => {
    if (open) {
      setTerm("");
      setHits([]);
      setError(null);
    }
  }, [open]);

  // Debounced search (editor uses ~500 ms in the All-tab).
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
    <Modal title={t("search.title")} onClose={onClose}>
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
        {loading && <p className="hint">{t("search.in_progress")}</p>}
        {!loading && term.trim().length >= 2 && hits.length === 0 && !error && (
          <p className="hint">{t("search.no_results")}</p>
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
    </Modal>
  );
}
