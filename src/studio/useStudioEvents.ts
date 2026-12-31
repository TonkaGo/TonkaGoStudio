// Studio event stream (SSE): every visible window refreshes its trees when
// an element changes. A browser allows only six connections per address over
// HTTP/1.1, so windows in the background give theirs back. Otherwise a few
// open windows block every further request.
import { useEffect } from "react";

interface StudioEvent {
  type: string;
  kind?: string;
  id?: number;
}

const refreshTrees = () => window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));

export function useStudioEvents(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let source: EventSource | undefined;

    const connect = () => {
      source = new EventSource("/admin/api/v1/events");
      source.onmessage = (message) => {
        try {
          // Element changes name a kind. Job progress does not.
          if ((JSON.parse(message.data) as StudioEvent).kind) refreshTrees();
        } catch {
          // Malformed line: ignore.
        }
      };
    };
    const disconnect = () => {
      source?.close();
      source = undefined;
    };
    const followVisibility = () => {
      if (document.hidden) {
        disconnect();
      } else if (!source) {
        connect();
        // Catch up on changes from the time in the background.
        refreshTrees();
      }
    };

    if (!document.hidden) connect();
    document.addEventListener("visibilitychange", followVisibility);
    return () => {
      document.removeEventListener("visibilitychange", followVisibility);
      disconnect();
    };
  }, [enabled]);
}
