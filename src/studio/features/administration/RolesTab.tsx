// Roles tab of the Verwaltungsbereich (editor-style): roles bundle
// global permissions and per-path workspace grants; users get roles
// assigned in the users tab. Admin-only.
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import {
  createRole,
  deleteRole,
  getRole,
  listPermissionCatalog,
  listRoles,
  updateRole,
  type RoleDetail,
  type RolePermission,
  type RoleView,
  type WorkspaceGrant,
} from "../../../api/roles";
import { listClasses } from "../../../api/endpoints";
import type { Class } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { ReferenceInput } from "../../ui/ReferenceInput";
import { Icon } from "../../ui/Icon";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";

const RIGHTS: { key: keyof Omit<WorkspaceGrant, "element_type" | "path_prefix">; label: string }[] = [
  { key: "can_list", label: "List" },
  { key: "can_view", label: "View" },
  { key: "can_create", label: "Create" },
  { key: "can_save", label: "Save" },
  { key: "can_publish", label: "Publish" },
  { key: "can_rename", label: "Rename" },
  { key: "can_delete", label: "Delete" },
];

// emptyDraft is the create form state.
function emptyDraft() {
  return {
    name: "",
    description: "",
    permissions: [] as string[],
    workspaces: [] as WorkspaceGrant[],
    allowed_classes: [] as string[],
  };
}

// permissionGroups splits the catalog into the core rights (no group,
// first) and one section per bundle group, keeping the server order.
function permissionGroups(catalog: RolePermission[]): [string, RolePermission[]][] {
  const groups = new Map<string, RolePermission[]>([["", []]]);
  for (const entry of catalog) {
    const group = entry.group ?? "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(entry);
  }
  return [...groups.entries()].filter(([, entries]) => entries.length > 0);
}

export interface RoleActions {
  save: () => void;
  discard: () => void;
  reloadRole: () => void;
  deleteRole: () => void;
  busy: boolean;
  canDelete: boolean;
  dirty: boolean;
}

export function RolesTab({
  embedded,
  selectedRoleId,
  creatingRole,
  onActions,
  onCreated,
  onSaved,
  onDeleted,
}: {
  embedded?: boolean;
  selectedRoleId?: number | null;
  creatingRole?: boolean;
  onActions?: (actions: RoleActions | null) => void;
  onCreated?: (id: number) => void;
  // onSaved lets the page refresh its role list (names in the sidebar
  // and the tab titles) after a rename.
  onSaved?: () => void;
  onDeleted?: () => void;
} = {}) {
  const t = useT();
  const elementGroups: { type: WorkspaceGrant["element_type"]; label: string }[] = [
    { type: "document", label: t("roles.for_documents") },
    { type: "asset", label: t("roles.for_assets") },
    { type: "object", label: t("roles.for_objects") },
  ];
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [catalog, setCatalog] = useState<RolePermission[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  // baseline is the last loaded/saved draft; dirty compares against it.
  const [baseline, setBaseline] = useState(() => JSON.stringify(emptyDraft()));
  const applyDraft = (next: ReturnType<typeof emptyDraft>) => {
    setDraft(next);
    setBaseline(JSON.stringify(next));
  };
  const dirty = JSON.stringify(draft) !== baseline;
  const [saving, setSaving] = useState(false);
  const [pendingPaths, setPendingPaths] = useState(0);
  const busy = saving || pendingPaths > 0;

  const load = useCallback(() => {
    void listRoles()
      .then(setRoles)
      .catch((err) => pushErrorToast(messageOf(err)));
  }, []);

  useEffect(() => {
    load();
    void listPermissionCatalog().then(setCatalog).catch(() => setCatalog([]));
    void listClasses().then(setClasses).catch(() => setClasses([]));
  }, [load]);

  const openRole = (role: RoleView) => {
    setSelectedId(role.id);
    setCreating(false);
    void getRole(role.id)
      .then((detail: RoleDetail) =>
        applyDraft({
          name: detail.name,
          description: detail.description,
          permissions: detail.permissions ?? [],
          workspaces: detail.workspaces ?? [],
          allowed_classes: detail.allowed_classes ?? [],
        }),
      )
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  const startCreate = () => {
    setCreating(true);
    setSelectedId(null);
    applyDraft(emptyDraft());
  };

  useEffect(() => {
    if (!embedded) return;
    if (creatingRole) {
      if (!creating) startCreate();
      return;
    }
    if (selectedRoleId != null) {
      const role = roles.find((candidate) => candidate.id === selectedRoleId);
      if (role && selectedId !== role.id) {
        void openRole(role);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, selectedRoleId, creatingRole, roles]);

  const reloadDraft = () => {
    if (creating) {
      startCreate();
      return;
    }
    const role = roles.find((candidate) => candidate.id === selectedId);
    if (role) void openRole(role);
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: reloadDraft,
      reloadRole: reloadDraft,
      deleteRole: () => {
        const role = roles.find((candidate) => candidate.id === selectedId);
        if (role) void remove(role);
      },
      busy,
      canDelete: !creating && selectedId !== null,
      dirty,
    });
  });

  const patchGrant = (index: number, patch: Partial<WorkspaceGrant>, expected?: WorkspaceGrant) => {
    setDraft((current) => ({
      ...current,
      // A pending tree lookup must never update a replacement row or a different role.
      workspaces: current.workspaces.map((grant, i) =>
        i === index && (!expected || grant === expected) ? { ...grant, ...patch } : grant,
      ),
    }));
  };

  const togglePermission = (key: string) => {
    setDraft((current) => ({
      ...current,
      permissions: current.permissions.includes(key)
        ? current.permissions.filter((candidate) => candidate !== key)
        : [...current.permissions, key],
    }));
  };

  const save = async () => {
    if (busy) return;
    setSaving(true);
    const payload = {
      name: draft.name.trim(),
      description: draft.description,
      permissions: draft.permissions,
      workspaces: draft.workspaces,
      allowed_classes: draft.allowed_classes,
    };
    try {
      if (creating) {
        const created = await createRole(payload, csrfToken ?? "");
        useToastStore.getState().push(t("roles.created"), "success");
        setCreating(false);
        setSelectedId(created.id);
        if (embedded) onCreated?.(created.id);
        load();
        void getRole(created.id).then((detail) =>
          applyDraft({
            name: detail.name,
            description: detail.description,
            permissions: detail.permissions ?? [],
            workspaces: detail.workspaces ?? [],
            allowed_classes: detail.allowed_classes ?? [],
          }),
        );
      } else if (selectedId !== null) {
        const updated = await updateRole(selectedId, payload, csrfToken ?? "");
        // Keep the draft in step with what the server stored (trimmed name).
        applyDraft({ ...draft, name: updated?.name ?? payload.name });
        if (embedded) onSaved?.();
        useToastStore.getState().push(t("roles.saved"), "success");
        load();
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (role: RoleView) => {
    try {
      await deleteRole(role.id, csrfToken ?? "");
      useToastStore.getState().push(t("roles.deleted", { name: role.name }), "success");
      if (selectedId === role.id) {
        setSelectedId(null);
        applyDraft(emptyDraft());
        setCreating(false);
      }
      load();
      if (embedded && selectedId === role.id) onDeleted?.();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <div className="roles-tab">
      {!embedded && <h2>{t("roles.title")}</h2>}
      <div className="roles-layout">
        {!embedded && (
        <div className="roles-list">
          <button type="button" className="sidebar-action" onClick={startCreate}>
            <Icon name="add" aria-hidden /> {t("roles.new")}
          </button>
          <ul>
            {roles.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  className={selectedId === role.id ? "tree-label tree-selected" : "tree-label"}
                  onClick={() => openRole(role)}
                >
                  {role.name}
                  <span className="tree-hint"> ({role.user_count})</span>
                </button>
                <button
                  type="button"
                  className="tree-row-action"
                  aria-label={t("roles.delete_row", { name: role.name })}
                  onClick={() => {
                    void uiConfirm(t("roles.delete_confirm", { name: role.name }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }).then((confirmed) => {
                      if (confirmed) {
                        void remove(role);
                      }
                    });
                  }}
                >
                  <Icon name="close" aria-hidden />
                </button>
              </li>
            ))}
            {roles.length === 0 && <li className="tree-empty">{t("roles.none")}</li>}
          </ul>
        </div>
        )}
        <div className="roles-detail">
          {(creating || selectedId !== null) && (
            <>
              <h3>{creating ? t("roles.new") : draft.name || t("roles.edit")}</h3>
              <section className="roles-card roles-card-fields">
                <label>
                  {t("common.name")}
                  <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                </label>
                <label>
                  {t("roles.description")}
                  <input
                    value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  />
                </label>
              </section>
              {permissionGroups(catalog).map(([group, entries]) => (
                <section key={group || "core"} className="roles-card">
                  <h4>{group === "scope.site" ? t("roles.site_scope") : group || t("roles.global_rights")}</h4>
                  {group === "scope.site" && <p className="tree-hint">{t("roles.site_scope_hint")}</p>}
                  <div className="permission-grid">
                    {entries.map((permission) => (
                      <label key={permission.key} className="checkbox" title={permission.description || undefined}>
                        <input
                          type="checkbox"
                          checked={draft.permissions.includes(permission.key)}
                          onChange={() => togglePermission(permission.key)}
                        />
                        <span>
                          {permission.label} <span className="tree-hint">({permission.key})</span>
                          {permission.description && <span className="permission-description">{permission.description}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
              ))}
              {classes.length > 0 && (
                <section className="roles-card">
                  <h4>{t("roles.allowed_classes")}</h4>
                  <p className="hint">
                    {t("roles.classes_hint")}
                  </p>
                  <div className="permission-grid">
                    {classes.map((cls) => {
                      const key = cls.key || cls.name;
                      return (
                        <label key={key} className="checkbox">
                          <input
                            type="checkbox"
                            checked={draft.allowed_classes.includes(key)}
                            onChange={() =>
                              setDraft((current) => ({
                                ...current,
                                allowed_classes: current.allowed_classes.includes(key)
                                  ? current.allowed_classes.filter((candidate) => candidate !== key)
                                  : [...current.allowed_classes, key],
                              }))
                            }
                          />
                          {cls.name} <span className="tree-hint">({key})</span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              )}
              {elementGroups.map((group) => {
                const rows = draft.workspaces
                  .map((grant, index) => ({ grant, index }))
                  .filter((row) => row.grant.element_type === group.type);
                return (
                  <section key={group.type} className="roles-card workspace-group">
                    <h4>
                      {t("roles.workspace")} {group.label}
                      <span className="studio-pill">{rows.length}</span>
                    </h4>
                    {group.type === "document" && rows.length > 0 && (
                      <p className="tree-hint">{t("selector.drag_hint")}</p>
                    )}
                    {rows.length > 0 && (
                      <table className="workspace-table">
                        <thead>
                          <tr>
                            <th>{t("common.path")}</th>
                            {RIGHTS.map((right) => (
                              <th key={right.key}>{right.label}</th>
                            ))}
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map(({ grant, index }) => (
                            <tr key={index}>
                              <td>
                                {grant.element_type === "document" ? (
                                  <ReferenceInput
                                    editablePath
                                    fixedKind="document"
                                    ariaLabel={t("common.path")}
                                    value={grant.path_prefix}
                                    disabled={saving}
                                    onResolving={(pending) => setPendingPaths((count) => count + (pending ? 1 : -1))}
                                    onChange={(path) => patchGrant(index, { path_prefix: path }, grant)}
                                  />
                                ) : (
                                  <input
                                    value={grant.path_prefix}
                                    onChange={(event) => patchGrant(index, { path_prefix: event.target.value })}
                                  />
                                )}
                              </td>
                              {RIGHTS.map((right) => (
                                <td key={right.key}>
                                  <input
                                    type="checkbox"
                                    disabled={busy}
                                    checked={grant[right.key]}
                                    onChange={(event) => patchGrant(index, { [right.key]: event.target.checked })}
                                  />
                                </td>
                              ))}
                              <td className="workspace-remove">
                                <button
                                  type="button"
                                  className="icon-button danger"
                                  disabled={busy}
                                  aria-label={t("roles.workspace_remove")}
                                  onClick={() =>
                                    setDraft((current) => ({
                                      ...current,
                                      workspaces: current.workspaces.filter((_, i) => i !== index),
                                    }))
                                  }
                                >
                                  <Icon name="close" aria-hidden />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <button
                      type="button"
                      className="workspace-add"
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          workspaces: [
                            ...current.workspaces,
                            {
                              element_type: group.type,
                              path_prefix: "/",
                              can_list: false,
                              can_view: false,
                              can_create: false,
                              can_save: false,
                              can_publish: false,
                              can_rename: false,
                              can_delete: false,
                            },
                          ],
                        }))
                      }
                    >
                      <Icon name="add" aria-hidden /> {t("common.path")}
                    </button>
                  </section>
                );
              })}
              {!embedded && (
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => void save()}>
                  {busy ? t("common.save_busy") : t("common.save")}
                </button>
              </div>
              )}
            </>
          )}
          {!creating && selectedId === null && <p className="hint">{t("roles.select_hint")}</p>}
        </div>
      </div>
    </div>
  );
}
