// useGridView: list or tiles for one grid, remembered in the user profile
// under the grid key plus ".view". Returns the button for the toolbar.
import { useState, type ReactNode } from "react";

import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { useGridProfileStore } from "./gridProfile";
import { StudioButton } from "./StudioButton";
import { pushErrorToast } from "./toastStore";

export type GridView = "tiles" | "list";

export function useGridView(gridKey: string, disabled = false): { view: GridView; viewButton: ReactNode } {
  const t = useT();
  const owner = useAuthStore((state) => state.user?.id);
  const csrf = useAuthStore((state) => state.csrfToken);
  const viewKey = `${gridKey}.view`;
  const saved = useGridProfileStore((state) => (state.owner === owner ? state.layouts[viewKey]?.[0] : undefined));
  const view: GridView = saved === "tiles" ? "tiles" : "list";
  const [saving, setSaving] = useState(false);
  const change = async () => {
    setSaving(true);
    try {
      await useGridProfileStore.getState().save(csrf ?? "", viewKey, [view === "tiles" ? "list" : "tiles"]);
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };
  return {
    view,
    viewButton: (
      <StudioButton
        icon={view === "tiles" ? "view_list" : "grid_view"}
        variant="ghost"
        disabled={disabled || saving}
        onClick={() => void change()}
      >
        {t(view === "tiles" ? "folder.view_list" : "folder.view_tiles")}
      </StudioButton>
    ),
  };
}
