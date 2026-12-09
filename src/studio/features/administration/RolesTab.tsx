// Roles tab of the Verwaltungsbereich (editor-style): roles bundle
// global permissions and per-path workspace grants; users get roles
// assigned in the users tab. Admin-only.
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
import { Icon } from "../../ui/Icon";

const ELEMENT_GROUPS: { type: WorkspaceGrant["element_type"]; label: string }[] = [
  { type: "document", label: "Dokumente" },
  { type: "asset", label: "Assets" },
  { type: "object", label: "Objekte" },
];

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

export function RolesTab() {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [catalog, setCatalog] = useState<RolePermission[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void listRoles()
      .then(setRoles)
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(() => {
    load();
    void listPermissionCatalog().then(setCatalog).catch(() => setCatalog([]));
    void listClasses().then(setClasses).catch(() => setClasses([]));
  }, [load]);

  const openRole = (role: RoleView) => {
    setSelectedId(role.id);
    setCreating(false);
    setError(null);
    setNotice(null);
    void getRole(role.id)
      .then((detail: RoleDetail) =>
        setDraft({
          name: detail.name,
          description: detail.description,
          permissions: detail.permissions ?? [],
          workspaces: detail.workspaces ?? [],
          allowed_classes: detail.allowed_classes ?? [],
        }),
      )
      .catch((err) => setError(messageOf(err)));
  };

  const startCreate = () => {
    setCreating(true);
    setSelectedId(null);
    setDraft(emptyDraft());
    setError(null);
    setNotice(null);
  };

  const patchGrant = (index: number, patch: Partial<WorkspaceGrant>) => {
    setDraft((current) => ({
      ...current,
      workspaces: current.workspaces.map((grant, i) => (i === index ? { ...grant, ...patch } : grant)),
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
    setBusy(true);
    setError(null);
    setNotice(null);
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
        setNotice("Rolle angelegt.");
        setCreating(false);
        setSelectedId(created.id);
        load();
        void getRole(created.id).then((detail) =>
          setDraft({
            name: detail.name,
            description: detail.description,
            permissions: detail.permissions ?? [],
            workspaces: detail.workspaces ?? [],
            allowed_classes: detail.allowed_classes ?? [],
          }),
        );
      } else if (selectedId !== null) {
        await updateRole(selectedId, payload, csrfToken ?? "");
        setNotice("Rolle gespeichert.");
        load();
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (role: RoleView) => {
    setError(null);
    setNotice(null);
    try {
      await deleteRole(role.id, csrfToken ?? "");
      setNotice(`Rolle „${role.name}“ gelöscht.`);
      if (selectedId === role.id) {
        setSelectedId(null);
        setDraft(emptyDraft());
        setCreating(false);
      }
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  return (
    <div className="roles-tab">
      <h2>Rollen</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <div className="roles-layout">
        <div className="roles-list">
          <button type="button" className="sidebar-action" onClick={startCreate}>
            <Icon name="add" aria-hidden /> Neue Rolle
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
                  aria-label={`Rolle ${role.name} löschen`}
                  onClick={() => {
                    void uiConfirm(`Rolle „${role.name}“ löschen?`, { title: "Löschen", confirmLabel: "Löschen", danger: true }).then((confirmed) => {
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
            {roles.length === 0 && <li className="tree-empty">Keine Rollen</li>}
          </ul>
        </div>
        <div className="roles-detail">
          {(creating || selectedId !== null) && (
            <>
              <h3>{creating ? "Neue Rolle" : draft.name || "Rolle bearbeiten"}</h3>
              <label>
                Name
                <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label>
                Beschreibung
                <input
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
              </label>
              <h4>Globale Rechte</h4>
              <div className="permission-grid">
                {catalog.map((permission) => (
                  <label key={permission.key} className="checkbox">
                    <input
                      type="checkbox"
                      checked={draft.permissions.includes(permission.key)}
                      onChange={() => togglePermission(permission.key)}
                    />
                    {permission.label} <span className="tree-hint">({permission.key})</span>
                  </label>
                ))}
              </div>
              {classes.length > 0 && (
                <>
                  <h4>Erlaubte Objekt-Klassen</h4>
                  <p className="hint">
                    Leer = alle Klassen. Nicht aufgeführte Klassen kann der Benutzer nicht anlegen.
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
                </>
              )}
              {ELEMENT_GROUPS.map((group) => {
                const rows = draft.workspaces
                  .map((grant, index) => ({ grant, index }))
                  .filter((row) => row.grant.element_type === group.type);
                return (
                  <div key={group.type} className="workspace-group">
                    <h4>
                      Arbeitsbereich {group.label}
                      <button
                        type="button"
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
                        <Icon name="add" aria-hidden /> Pfad
                      </button>
                    </h4>
                    {rows.length > 0 && (
                      <table className="workspace-table">
                        <thead>
                          <tr>
                            <th>Pfad</th>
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
                                <input
                                  value={grant.path_prefix}
                                  onChange={(event) => patchGrant(index, { path_prefix: event.target.value })}
                                />
                              </td>
                              {RIGHTS.map((right) => (
                                <td key={right.key}>
                                  <input
                                    type="checkbox"
                                    checked={grant[right.key]}
                                    onChange={(event) => patchGrant(index, { [right.key]: event.target.checked })}
                                  />
                                </td>
                              ))}
                              <td>
                                <button
                                  type="button"
                                  aria-label="Arbeitsbereich entfernen"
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
                  </div>
                );
              })}
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => void save()}>
                  {busy ? "Speichern …" : "Speichern"}
                </button>
              </div>
            </>
          )}
          {!creating && selectedId === null && <p className="hint">Rolle links auswählen oder anlegen.</p>}
        </div>
      </div>
    </div>
  );
}
