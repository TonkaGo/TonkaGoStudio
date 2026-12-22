import type { ObjectDetail } from "../../../api/types";

/**
 * The state an editor continues with: inherited values, else the newest
 * saved version. The published data would drop a newer draft.
 */
export function workingData(detail: ObjectDetail): Record<string, unknown> {
  return detail.inheritance?.effective_data ?? detail.working_data ?? (detail.object.data as Record<string, unknown> | null) ?? {};
}
