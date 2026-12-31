// Takes an object offline from a menu, without an open editor.
import { getObject, saveInheritedObject, saveObject, unpublishObject } from "../../../api/endpoints";
import type { ObjectDetail } from "../../../api/types";

const WITHDRAWN = "tonkago:object-withdrawn";

/** The changes saved since the last publication, null when there are none. */
export function newerDraft(detail: ObjectDetail): Record<string, unknown> | null {
  if (detail.versions[0]?.kind !== "save") return null;
  return detail.inheritance?.overrides ?? detail.working_data ?? null;
}

/**
 * Withdraws the publication. The server continues with the published
 * content, so a newer draft is stored again and stays the current state.
 */
export async function withdrawObject(csrfToken: string, id: number): Promise<void> {
  const detail = await getObject(id);
  const draft = newerDraft(detail);
  const { version } = await unpublishObject(csrfToken, id, detail.versions[0]?.number ?? 0);
  try {
    if (draft) {
      await (detail.inheritance ? saveInheritedObject : saveObject)(csrfToken, id, draft, version);
    }
  } finally {
    window.dispatchEvent(new CustomEvent<number>(WITHDRAWN, { detail: id }));
  }
}

/** Tells an open editor that its object was withdrawn elsewhere. */
export function onObjectWithdrawn(id: number, handler: () => void): () => void {
  const listener = (event: Event) => {
    if ((event as CustomEvent<number>).detail === id) handler();
  };
  window.addEventListener(WITHDRAWN, listener);
  return () => window.removeEventListener(WITHDRAWN, listener);
}
