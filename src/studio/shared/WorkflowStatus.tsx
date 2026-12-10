// WorkflowStatus: current place of the element per workflow plus its
// allowed transitions (editor-style state machine in the tab).
import { useT } from "../i18n";
import { useCallback, useEffect, useState } from "react";

import { apiFetch, apiJson } from "../../api/client";
import { useAuthStore } from "../auth/authStore";

// WorkflowDefinitionView mirrors the API definition.
interface WorkflowDefinitionView {
  key: string;
  label: string;
  initial_place: string;
  places: Record<string, string>;
  transitions: { from: string; to: string; label: string }[];
  element_kinds: string[];
}

// WorkflowStateView mirrors the API state row.
interface WorkflowStateView {
  place: string;
  place_label: string;
}

export function WorkflowStatus({ kind, id, refreshKey }: { kind: "document" | "asset" | "object"; id: number; refreshKey?: number }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [definitions, setDefinitions] = useState<WorkflowDefinitionView[]>([]);
  const [states, setStates] = useState<Record<string, WorkflowStateView>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiJson<WorkflowDefinitionView[]>("/workflows")
      .then(async (all) => {
        setDefinitions((all ?? []).filter((definition) => definition.element_kinds.includes(kind)));
        const next: Record<string, WorkflowStateView> = {};
        for (const definition of all ?? []) {
          if (!definition.element_kinds.includes(kind)) continue;
          try {
            next[definition.key] = await apiJson<WorkflowStateView>(
              `/elements/${kind}/${id}/workflows/${definition.key}`,
            );
          } catch {
            // Element ohne Rechte: Zustand ausblenden.
          }
        }
        setStates(next);
      })
      .catch(() => setDefinitions([]));
  }, [kind, id]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const transition = async (workflowKey: string, to: string) => {
    setError(null);
    try {
      await apiFetch(`/elements/${kind}/${id}/workflows/${workflowKey}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to }),
      }, csrfToken ?? undefined);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("workflow.transition_failed"));
    }
  };

  if (definitions.length === 0) {
    return null;
  }
  return (
    <div className="workflow-status">
      {error && <p role="alert">{error}</p>}
      {definitions.map((definition) => {
        const state = states[definition.key];
        return (
          <div key={definition.key} className="workflow-card">
            <h4>
              {definition.label}
              {state && <span className="workflow-place">{state.place_label ?? state.place}</span>}
            </h4>
            <div className="workflow-transitions">
              {definition.transitions
                .filter((transitionDef) => transitionDef.from === state?.place)
                .map((transitionDef) => (
                  <button
                    key={transitionDef.from + transitionDef.to}
                    type="button"
                    onClick={() => void transition(definition.key, transitionDef.to)}
                  >
                    {transitionDef.label}
                  </button>
                ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
