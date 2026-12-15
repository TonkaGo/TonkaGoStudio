// Users page in the shared SettingsWorkspace layout: user list
// on the left, opened users as sub-tabs above the editor
// (profile, active flag, role assignment, password reset —
// all preserved from the standalone tab), shared bottom bar
// (reload / new / discard / save) below.
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { UsersTab, type UserActions } from "./UsersTab";

interface UserSummary {
  id: number;
  username: string;
  display_name: string;
}

export function UsersPage() {
  const t = useT();
  const [users, setUsers] = useState<UserSummary[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, UserActions>());
  const [, setActionsTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setUsers(await apiJson<UserSummary[]>("/users"));
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerActions = (id: string | number) => (actions: UserActions | null) => {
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

  return (
    <SettingsWorkspace
      items={users.map((row) => ({
        id: row.id,
        label: `${row.display_name} (${row.username})`,
        icon: <Icon name="group" aria-hidden />,
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        actionsRef.current.delete(String(id));
        close(id);
      }}
      onReorder={reorder}
      onCreate={() => select("new")}
      createLabel={t("users.new")}
      onReload={() => void load()}
      footerActions={
        activeActions ? (
          <>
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
          <p className="hint">{t("users.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <UsersTab
                embedded
                selectedUserId={String(id) === "new" ? null : Number(id)}
                creatingUser={String(id) === "new"}
                onActions={registerActions(id)}
                onCreated={(newId) => {
                  select(newId);
                  close(String(id));
                  void load();
                }}
                onClosed={() => close(String(id))}
              />
            </div>
          ))
        )
      }
    </SettingsWorkspace>
  );
}
