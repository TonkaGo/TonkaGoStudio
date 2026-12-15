// Roles page in the shared SettingsWorkspace layout: role list
// on the left, opened roles as sub-tabs above the editor,
// shared bottom bar (reload / new / delete / save) below.
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { deleteRole, listRoles, type RoleView } from "../../../api/roles";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { RolesTab, type RoleActions } from "./RolesTab";

export function RolesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, RoleActions>());
  const [, setActionsTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setRoles(await listRoles());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerActions = (id: string | number) => (actions: RoleActions | null) => {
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

  const deleteById = async (id: number, label: string) => {
    if (!(await uiConfirm(t("roles.delete_confirm", { name: label }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await deleteRole(id, csrfToken ?? "");
      useToastStore.getState().push(t("roles.deleted", { name: label }), "success");
      close(id);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <SettingsWorkspace
      items={roles.map((row) => ({
        id: row.id,
        label: row.name,
        icon: <Icon name="lock" aria-hidden />,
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
          action: () => void deleteById(Number(item.id), item.label),
        },
      ]}
      onCreate={() => select("new")}
      createLabel={t("roles.new")}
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
              onClick={activeActions.reloadRole}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <button type="button" className="context-danger" disabled={activeActions.busy || !activeActions.canDelete} onClick={activeActions.deleteRole}>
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
          <p className="hint">{t("roles.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <RolesTab
                embedded
                selectedRoleId={String(id) === "new" ? null : Number(id)}
                creatingRole={String(id) === "new"}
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
