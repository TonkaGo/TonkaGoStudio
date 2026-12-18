// Roles page in the shared SettingsWorkspace layout: role list
// on the left, opened roles as sub-tabs above the editor,
// shared action footer (reload / delete / discard / save) below.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { deleteRole, listRoles, type RoleView } from "../../../api/roles";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { RolesTab, type RoleActions } from "./RolesTab";

export function RolesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const editors = useEditorRegistry<RoleActions>(activeId);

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

  const activeActions = editors.active;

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
        editors.forget(id);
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
      onReload={() => {
        void load();
        activeActions?.reloadRole();
      }}
      reloadDisabled={activeActions?.busy}
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("roles.select_hint")}
      footerActions={
        activeActions ? (
          <button
            type="button"
            className="icon-button danger"
            aria-label={t("common.delete")}
            title={t("common.delete")}
            disabled={activeActions.busy || !activeActions.canDelete}
            onClick={activeActions.deleteRole}
          >
            <Icon name="delete" aria-hidden />
          </button>
        ) : null
      }
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor" hidden={String(id) !== String(active)}>
            <RolesTab
              embedded
              selectedRoleId={String(id) === "new" ? null : Number(id)}
              creatingRole={String(id) === "new"}
              onActions={editors.register(id)}
              onCreated={(newId) => {
                select(newId);
                close(String(id));
                void load();
              }}
              onSaved={() => void load()}
              onDeleted={() => {
                close(String(id));
                void load();
              }}
            />
          </div>
        ))
      }
    </SettingsWorkspace>
  );
}
