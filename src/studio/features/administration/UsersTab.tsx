import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
// Users tab of the Verwaltungsbereich: list, create, edit (profile +
// active flag) and password resets. Requires the users.manage permission.
import { useT, STUDIO_LANGUAGES } from "../../i18n";
import { useEffect, useState } from "react";

import { ApiError } from "../../../api/client";
import { apiFetch, apiJson } from "../../../api/client";
import { assignUserRole, listRoles, listUserRoles, unassignUserRole, type RoleView } from "../../../api/roles";
import * as endpoints from "../../../api/endpoints";
import type { LoginOptions } from "../../../api/types";
import { PasswordInput } from "../../auth/PasswordInput";
import { PasswordStrengthMeter } from "../../auth/PasswordStrengthMeter";
import { assessPassword } from "../../auth/passwordStrength";
import { useAuthStore } from "../../auth/authStore";
import { ReauthCancelled, withReauth } from "../../auth/reauth";
import { uiConfirm } from "../../ui/dialogs";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { LanguagePicker } from "../../ui/LanguagePicker";
import type { Language } from "../../../api/languages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

// Second factors of a user as the admin sees them (GET /users/{id}/twofa).
interface TwoFactorStatus {
  email_code: boolean;
  passkeys: number;
  enabled: boolean;
}

interface StudioUser {
  id: number;
  username: string;
  email: string;
  display_name: string;
  language: string;
  is_admin: boolean;
  active: boolean;
}

// Only the studio system languages are valid user interface languages
// (translations for other codes are not shipped).
const STUDIO_LANGUAGE_CHOICES: Language[] = STUDIO_LANGUAGES.map((language) => ({
  code: language.code,
  name: language.name,
  is_default: false,
  active: true,
  fallbacks: [],
  is_mandatory: false,
}));

export interface UserActions {
  save: () => void;
  discard: () => void;
  busy: boolean;
  dirty: boolean;
}

export function UsersTab({
  embedded,
  selectedUserId,
  creatingUser,
  onActions,
  onCreated,
  onClosed,
}: {
  embedded?: boolean;
  selectedUserId?: number | null;
  creatingUser?: boolean;
  onActions?: (actions: UserActions | null) => void;
  onCreated?: (id: number) => void;
  onClosed?: () => void;
} = {}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const currentUser = useAuthStore((state) => state.user);
  const isAdmin = Boolean(currentUser?.is_admin);
  const [twoFactor, setTwoFactor] = useState<TwoFactorStatus | null>(null);
  const [users, setUsers] = useState<StudioUser[]>([]);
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
      .catch((err) => pushErrorToast(messageOf(err)));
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

  // Second-factor status of the opened user (admins only; the own
  // account is managed in the profile).
  const editingId = editing?.id ?? null;
  useEffect(() => {
    setTwoFactor(null);
    if (editingId === null || !isAdmin) {
      return;
    }
    void apiJson<TwoFactorStatus>(`/users/${editingId}/twofa`)
      .then(setTwoFactor)
      .catch(() => setTwoFactor(null));
  }, [editingId, isAdmin]);

  const resetTwoFactor = async (user: StudioUser) => {
    const confirmed = await uiConfirm(t("users.twofa_reset_confirm", { username: user.username }), {
      title: t("users.twofa_reset"),
      confirmLabel: t("users.twofa_reset"),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      await withReauth(() =>
        apiFetch(`/users/${user.id}/twofa/reset`, { method: "POST", body: "{}" }, useAuthStore.getState().csrfToken ?? ""),
      );
      setTwoFactor({ email_code: false, passkeys: 0, enabled: false });
      useToastStore.getState().push(t("users.twofa_reset_done", { username: user.username }), "success");
    } catch (err) {
      if (err instanceof ReauthCancelled) {
        return;
      }
      pushErrorToast(messageOf(err));
    }
  };

  const toggleRole = async (role: RoleView) => {
    if (!editing) {
      return;
    }
    try {
      if (userRoles.includes(role.id)) {
        await unassignUserRole(editing.id, role.id, csrfToken ?? "");
        setUserRoles((current) => current.filter((id) => id !== role.id));
      } else {
        await assignUserRole(editing.id, role.id, csrfToken ?? "");
        setUserRoles((current) => [...current, role.id]);
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  useEffect(load, []);
  useEffect(() => {
    if (!embedded) return;
    if (creatingUser) {
      setShowCreate(true);
      setEditing(null);
      return;
    }
    setShowCreate(false);
    if (selectedUserId != null) {
      const user = users.find((candidate) => candidate.id === selectedUserId);
      if (user && editing?.id !== user.id) {
        setEditing({ ...user });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, selectedUserId, creatingUser, users]);

  // dirty: a typed-in new user, or an edited copy whose saved fields
  // differ from the loaded user (the password has its own button).
  const original = editing ? users.find((candidate) => candidate.id === editing.id) : undefined;
  const savedFields = (user: StudioUser) => [user.email, user.display_name, user.language, user.active].join("\u0000");
  const dirty = creatingUser || showCreate
    ? !!(newUser.username || newUser.email || newUser.display_name || newUser.password)
    : !!editing && original !== undefined && savedFields(original) !== savedFields(editing);

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void (creatingUser || showCreate ? create() : saveEditing()),
      discard: () => {
        if (creatingUser || showCreate) {
          setNewUser({ username: "", email: "", display_name: "", password: "", is_admin: false });
          setShowCreate(false);
        }
        onClosed?.();
      },
      busy: false,
      dirty,
    });
  });


  const create = async () => {
    if (!newUser.username.trim()) {
      pushErrorToast(t("users.username_required"));
      return;
    }
    try {
      const created = await apiJson<StudioUser>("/users", {
        method: "POST",
        body: JSON.stringify(newUser),
      }, csrfToken ?? "");
      setNewUser({ username: "", email: "", display_name: "", password: "", is_admin: false });
      setShowCreate(false);
      if (embedded) onCreated?.(created.id);
      useToastStore.getState().push(t("users.created"), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const saveEditing = async () => {
    if (!editing) {
      return;
    }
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
      if (!embedded) setEditing(null);
      useToastStore.getState().push(t("users.saved"), "success");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const resetPassword = async (user: StudioUser) => {
    if (!assessPassword(newPassword, passwordPolicy, user.username, user.email).accepted) {
      pushErrorToast(t("users.password_min"));
      return;
    }
    try {
      await apiFetch(`/users/${user.id}/password`, {
        method: "POST",
        body: JSON.stringify({ password: newPassword }),
      }, csrfToken ?? "");
      setNewPassword("");
      useToastStore.getState().push(t("users.password_set", { username: user.username }), "success");
    } catch (err) {
      pushErrorToast(err instanceof ApiError ? err.message : t("users.action_failed"));
    }
  };

  return (
    <div className="users-tab">
      {!embedded && <h2>{t("users.title")}</h2>}
      {!embedded && (
        <StudioButton onClick={() => setShowCreate(!showCreate)}>
          {showCreate ? t("common.cancel") : <><Icon name="add" aria-hidden /> {t("users.new")}</>}
        </StudioButton>
      )}
      {showCreate && (
        <div className="user-form">
          <label>
            {t("users.username")}
            <StudioInput
              value={newUser.username}
              onChange={(event) => setNewUser({ ...newUser, username: event.target.value })}
              required
              aria-required="true"
            />
          </label>
          <label>
            {t("users.email")}
            <StudioInput value={newUser.email} onChange={(event) => setNewUser({ ...newUser, email: event.target.value })} />
          </label>
          <label>
            {t("users.display_name")}
            <StudioInput value={newUser.display_name} onChange={(event) => setNewUser({ ...newUser, display_name: event.target.value })} />
          </label>
          <label>
            {t("users.initial_password")}
            <PasswordInput value={newUser.password} onChange={(value) => setNewUser({ ...newUser, password: value })} />
          </label>
          <PasswordStrengthMeter password={newUser.password} policy={passwordPolicy} username={newUser.username} email={newUser.email} />
          <label className="checkbox">
            <StudioCheckbox
              checked={newUser.is_admin}
              onChange={(event) => setNewUser({ ...newUser, is_admin: event.target.checked })}
            />
            {t("users.administrator")}
          </label>
          <StudioButton variant="primary" onClick={() => void create()}>
            {t("common.save")}
          </StudioButton>
        </div>
      )}
      {!embedded && (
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
                <StudioButton onClick={() => setEditing({ ...user })}>
                  {t("common.edit")}
                </StudioButton>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
      {editing && (
        <div className="user-form">
          <h3>{editing.username} {t("users.edit_suffix")}</h3>
          <label>
            {t("users.email")}
            <StudioInput value={editing.email} onChange={(event) => setEditing({ ...editing, email: event.target.value })} />
          </label>
          <label>
            {t("users.display_name")}
            <StudioInput
              value={editing.display_name}
              onChange={(event) => setEditing({ ...editing, display_name: event.target.value })}
            />
          </label>
          <label>
            {t("users.language")}
            <LanguagePicker
              value={editing.language}
              onChange={(code) => setEditing({ ...editing, language: code })}
              languages={STUDIO_LANGUAGE_CHOICES}
              presets={[]}
              filterable={false}
              ariaLabel={t("users.language")}
            />
          </label>
          <label className="checkbox">
            <StudioCheckbox
              checked={editing.active}
              onChange={(event) => setEditing({ ...editing, active: event.target.checked })}
            />
            {t("users.active_hint")}
          </label>
          {!embedded && (
          <div className="actions">
            <StudioButton onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </StudioButton>
            <StudioButton variant="primary" onClick={() => void saveEditing()}>
              {t("common.save")}
            </StudioButton>
          </div>
          )}
          <h4>{t("users.roles")}</h4>
          {roles.length === 0 && <p className="hint">{t("users.no_roles")}</p>}
          {roles.map((role) => (
            <label key={role.id} className="checkbox">
              <StudioCheckbox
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
            <PasswordInput value={newPassword} onChange={setNewPassword} />
          </label>
          <PasswordStrengthMeter password={newPassword} policy={passwordPolicy} username={editing.username} email={editing.email} />
          <StudioButton onClick={() => void resetPassword(editing)}>
            {t("users.set_password")}
          </StudioButton>
          {isAdmin && editing.id !== currentUser?.id && (
            <>
              <h4>{t("users.twofa")}</h4>
              {twoFactor === null ? (
                <p className="hint">{t("users.twofa_loading")}</p>
              ) : twoFactor.enabled ? (
                <>
                  <p className="hint">
                    {[
                      twoFactor.email_code ? t("users.twofa_email_on") : null,
                      twoFactor.passkeys > 0 ? t("users.twofa_passkeys", { count: twoFactor.passkeys }) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="hint">{t("users.twofa_reset_hint")}</p>
                  <StudioButton icon="lock_reset" variant="danger" onClick={() => void resetTwoFactor(editing)}>
                    {t("users.twofa_reset")}
                  </StudioButton>
                </>
              ) : (
                <p className="hint">{t("users.twofa_off")}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
