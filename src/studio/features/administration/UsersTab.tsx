// Users tab of the Verwaltungsbereich: list, create, edit (profile +
// active flag) and password resets. Requires the users.manage permission.
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import { ApiError } from "../../../api/client";
import { apiFetch, apiJson } from "../../../api/client";
import { assignUserRole, listRoles, listUserRoles, unassignUserRole, type RoleView } from "../../../api/roles";
import * as endpoints from "../../../api/endpoints";
import type { LoginOptions } from "../../../api/types";
import { PasswordStrengthMeter } from "../../auth/PasswordStrengthMeter";
import { assessPassword } from "../../auth/passwordStrength";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";

interface StudioUser {
  id: number;
  username: string;
  email: string;
  display_name: string;
  language: string;
  is_admin: boolean;
  active: boolean;
}

export function UsersTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [users, setUsers] = useState<StudioUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newUser, setNewUser] = useState({ username: "", email: "", display_name: "", password: "", is_admin: false });
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<StudioUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [userRoles, setUserRoles] = useState<number[]>([]);
  const [passwordPolicy, setPasswordPolicy] = useState<LoginOptions["password_policy"] | null>(null);

  useEffect(() => {
    void endpoints.loginOptions()
      .then((options) => setPasswordPolicy(options.password_policy))
      .catch(() => setPasswordPolicy(null));
  }, []);

  const load = () => {
    void apiJson<StudioUser[]>("/users")
      .then(setUsers)
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(() => {
    void listRoles().then(setRoles).catch(() => setRoles([]));
  }, []);

  // Load the assigned roles when an editor opens (editor-style role
  // assignment; applies immediately, not only on save).
  useEffect(() => {
    if (editing === null) {
      return;
    }
    void listUserRoles(editing.id)
      .then((assigned) => setUserRoles(assigned.map((role) => role.id)))
      .catch(() => setUserRoles([]));
  }, [editing]);

  const toggleRole = async (role: RoleView) => {
    if (!editing) {
      return;
    }
    setError(null);
    try {
      if (userRoles.includes(role.id)) {
        await unassignUserRole(editing.id, role.id, csrfToken ?? "");
        setUserRoles((current) => current.filter((id) => id !== role.id));
      } else {
        await assignUserRole(editing.id, role.id, csrfToken ?? "");
        setUserRoles((current) => [...current, role.id]);
      }
    } catch (err) {
      setError(messageOf(err));
    }
  };

  useEffect(load, []);

  const create = async () => {
    setError(null);
    setNotice(null);
    try {
      await apiJson<StudioUser>("/users", {
        method: "POST",
        body: JSON.stringify(newUser),
      }, csrfToken ?? "");
      setNewUser({ username: "", email: "", display_name: "", password: "", is_admin: false });
      setShowCreate(false);
      setNotice(t("users.created"));
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const saveEditing = async () => {
    if (!editing) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/users/${editing.id}`, {
        method: "PUT",
        body: JSON.stringify({
          email: editing.email,
          display_name: editing.display_name,
          language: editing.language,
          active: editing.active,
        }),
      }, csrfToken ?? "");
      setEditing(null);
      setNotice(t("users.saved"));
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const resetPassword = async (user: StudioUser) => {
    if (!assessPassword(newPassword, passwordPolicy, user.username, user.email).accepted) {
      setError(t("users.password_min"));
      return;
    }
    setError(null);
    try {
      await apiFetch(`/users/${user.id}/password`, {
        method: "POST",
        body: JSON.stringify({ password: newPassword }),
      }, csrfToken ?? "");
      setNewPassword("");
      setNotice(t("users.password_set", { username: user.username }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("users.action_failed"));
    }
  };

  return (
    <div className="users-tab">
      <h2>{t("users.title")}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <button type="button" onClick={() => setShowCreate(!showCreate)}>
        {showCreate ? t("common.cancel") : <><Icon name="add" aria-hidden /> {t("users.new")}</>}
      </button>
      {showCreate && (
        <div className="user-form">
          <label>
            {t("users.username")}
            <input value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} />
          </label>
          <label>
            {t("users.email")}
            <input value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} />
          </label>
          <label>
            {t("users.display_name")}
            <input value={newUser.display_name} onChange={(event) => setNewUser({ ...newUser, display_name: event.target.value })} />
          </label>
          <label>
            {t("users.initial_password")}
            <input
              type="password"
              value={newUser.password}
              onChange={(event) => setNewUser({ ...newUser, password: event.target.value })}
            />
          </label>
          <PasswordStrengthMeter password={newUser.password} policy={passwordPolicy} username={newUser.username} email={newUser.email} />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={newUser.is_admin}
              onChange={(event) => setNewUser({ ...newUser, is_admin: event.target.checked })}
            />
            {t("users.administrator")}
          </label>
          <button type="button" onClick={() => void create()}>
            {t("common.create")}
          </button>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>{t("users.title")}</th>
            <th>{t("users.email")}</th>
            <th>Admin</th>
            <th>{t("users.active")}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>
                {user.display_name} ({user.username})
              </td>
              <td>{user.email}</td>
              <td>{user.is_admin ? "✓" : ""}</td>
              <td>{user.active ? "✓" : ""}</td>
              <td>
                <button type="button" onClick={() => setEditing({ ...user })}>
                  {t("common.edit")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing && (
        <div className="user-form">
          <h3>{editing.username} {t("users.edit_suffix")}</h3>
          <label>
            {t("users.email")}
            <input value={editing.email} onChange={(event) => setEditing({ ...editing, email: event.target.value })} />
          </label>
          <label>
            {t("users.display_name")}
            <input
              value={editing.display_name}
              onChange={(event) => setEditing({ ...editing, display_name: event.target.value })}
            />
          </label>
          <label>
            {t("users.language")}
            <input value={editing.language} onChange={(event) => setEditing({ ...editing, language: event.target.value })} />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={editing.active}
              onChange={(event) => setEditing({ ...editing, active: event.target.checked })}
            />
            {t("users.active_hint")}
          </label>
          <div className="actions">
            <button type="button" onClick={() => void saveEditing()}>
              {t("common.save")}
            </button>
            <button type="button" onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </button>
          </div>
          <h4>{t("users.roles")}</h4>
          {roles.length === 0 && <p className="hint">{t("users.no_roles")}</p>}
          {roles.map((role) => (
            <label key={role.id} className="checkbox">
              <input
                type="checkbox"
                checked={userRoles.includes(role.id)}
                onChange={() => void toggleRole(role)}
              />
              {role.name}
              {role.description && <span className="tree-hint"> — {role.description}</span>}
            </label>
          ))}
          <h4>{t("users.reset_password")}</h4>
          <label>
            {t("users.new_password_hint")}
            <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          </label>
          <PasswordStrengthMeter password={newPassword} policy={passwordPolicy} username={editing.username} email={editing.email} />
          <button type="button" onClick={() => void resetPassword(editing)}>
            {t("users.set_password")}
          </button>
        </div>
      )}
    </div>
  );
}
