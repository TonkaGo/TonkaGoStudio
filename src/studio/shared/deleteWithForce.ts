// Force-delete flow shared by the asset tree, tab and grid: the
// dependency guard answers 409 (code "dependencies") when other
// elements reference the asset; instead of surfacing the raw
// technical message as a dead end, ask once and retry with
// force=true (the recycle bin keeps the element restorable).
import { t } from "../i18n";
import { ApiError } from "../../api/client";
import { deleteAsset } from "../../api/assets";
import { uiConfirm } from "../ui/dialogs";

export async function deleteAssetWithForcePrompt(csrfToken: string, id: number): Promise<void> {
  try {
    await deleteAsset(csrfToken, id);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "dependencies") {
      throw err;
    }
    const ok = await uiConfirm(t("assets.delete_force_hint"), {
      title: t("common.delete"),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) {
      throw err;
    }
    await deleteAsset(csrfToken, id, true);
  }
}
