// Users page in the shared SettingsWorkspace layout: user list
// on the left, opened users as sub-tabs above the editor
// (profile, active flag, role assignment, password reset —
// all preserved from the standalone tab), shared bottom bar
// (reload / new / discard / save) below.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { apiJson } from "../../../api/client";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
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
  const editors = useEditorRegistry<UserActions>(activeId);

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

  const activeActions = editors.active;

  return (
    <SettingsWorkspace
      items={users.map((row) => ({
        id: row.id,
        label: row.display_name ? `${row.display_name} (${row.username})` : row.username,
        icon: <span className="settings-avatar" aria-hidden="true">{(row.display_name || row.username).slice(0, 1).toUpperCase()}</span>,
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        editors.forget(id);
        close(id);
      }}
      onReorder={reorder}
      onCreate={() => select("new")}
      createLabel={t("users.new")}
      onReload={() => void load()}
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("users.select_hint")}
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor" hidden={String(id) !== String(active)}>
            <UsersTab
              embedded
              selectedUserId={String(id) === "new" ? null : Number(id)}
              creatingUser={String(id) === "new"}
              onActions={editors.register(id)}
              onCreated={(newId) => {
                select(newId);
                close(String(id));
                void load();
              }}
              onClosed={() => close(String(id))}
            />
          </div>
        ))
      }
    </SettingsWorkspace>
  );
}
