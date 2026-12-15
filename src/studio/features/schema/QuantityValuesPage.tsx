// Quantity values (Mengenwerte) page in the shared
// SettingsWorkspace layout: unit list on the left, opened
// units as sub-tabs above the inline editor, shared bottom
// bar (reload / new / CSV export+import / delete / save).
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { QuantityValuesTab, type QuantityActions, type QuantityUnitSummary } from "./QuantityValuesTab";

export function QuantityValuesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [units, setUnits] = useState<QuantityUnitSummary[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, QuantityActions>());
  const [, setActionsTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setUnits(await apiJson<QuantityUnitSummary[]>("/quantity-values"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerActions = (id: string | number) => (actions: QuantityActions | null) => {
    const key = String(id);
    const previous = actionsRef.current.get(key);
    if (actions) {
      actionsRef.current.set(key, actions);
    } else {
      actionsRef.current.delete(key);
    }
    if (previous?.busy !== actions?.busy) {
      setActionsTick((current) => current + 1);
    }
  };

  const activeActions = activeId !== null ? actionsRef.current.get(String(activeId)) : undefined;

  const deleteById = async (id: string, label: string) => {
    if (!(await uiConfirm(t("quantityvalues.delete_confirm", { name: label }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await apiFetch(`/quantity-values/${encodeURIComponent(id)}`, { method: "DELETE" }, csrfToken ?? "");
      useToastStore.getState().push(t("quantityvalues.deleted"), "success");
      close(id);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <SettingsWorkspace
      items={units.map((row) => ({
        id: row.id,
        label: row.name || row.abbreviation || row.id,
        icon: <Icon name="straighten" aria-hidden />,
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        actionsRef.current.delete(String(id));
        close(id);
      }}
      onReorder={reorder}
      itemMenu={(item) => [
        {
          label: t("common.delete"), icon: "delete", danger: true,
          action: () => void deleteById(String(item.id), item.label),
        },
      ]}
      onCreate={() => select("new")}
      createLabel={t("common.new")}
      onReload={() => void load()}
      footerActions={
        activeActions ? (
          <>
            <button
              type="button"
              className="document-footer-reload"
              aria-label={t("common.reload")}
              title={t("common.reload")}
              disabled={activeActions.busy}
              onClick={activeActions.reloadQuantity}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={activeActions.busy}
              items={[
                { label: t("common.export"), icon: "download", onClick: activeActions.exportCSV },
                { label: t("common.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importQuantity },
              ]}
            />
            <button type="button" className="context-danger" disabled={activeActions.busy || !activeActions.canDelete} onClick={activeActions.deleteUnit}>
              {t("common.delete")}
            </button>
            <button type="button" className="context-danger" disabled={activeActions.busy} onClick={activeActions.discard}>
              {t("common.discard")}
            </button>
            <button type="button" className="primary" disabled={activeActions.busy} onClick={activeActions.save}>
              {t("common.save")}
            </button>
          </>
        ) : null
      }
    >
      {(active, open) =>
        open.length === 0 ? (
          <p className="hint">{t("quantityvalues.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <QuantityValuesTab
                embedded
                unitId={String(id)}
                onActions={registerActions(id)}
                onCreated={(newId) => {
                  select(newId);
                  close(String(id));
                  void load();
                }}
                onDeleted={() => {
                  close(String(id));
                  void load();
                }}
              />
            </div>
          ))
        )
      }
    </SettingsWorkspace>
  );
}
