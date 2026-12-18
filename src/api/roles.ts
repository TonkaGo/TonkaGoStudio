// Role administration API wrappers (editor-style roles with global
// permissions and per-path workspace grants). Admin-only endpoints.
import { apiFetch, apiJson } from "./client";

export interface RoleView {
  id: number;
  name: string;
  description: string;
  user_count: number;
  allowed_classes?: string[];
}

export interface RoleDetail extends RoleView {
  permissions: string[];
  workspaces: WorkspaceGrant[];
}

export interface WorkspaceGrant {
  element_type: "document" | "asset" | "object";
  path_prefix: string;
  can_list: boolean;
  can_view: boolean;
  can_create: boolean;
  can_save: boolean;
  can_publish: boolean;
  can_rename: boolean;
  can_delete: boolean;
}

export interface RolePermission {
  key: string;
  label: string;
  description?: string;
  // group is the heading of bundle rights (e.g. "KI"); core rights
  // have none.
  group?: string;
}

export function listRoles(): Promise<RoleView[]> {
  return apiJson<RoleView[]>("/roles");
}

export function getRole(id: number): Promise<RoleDetail> {
  return apiJson<RoleDetail>(`/roles/${id}`);
}

export function createRole(payload: {
  name: string;
  description: string;
  permissions: string[];
  workspaces: WorkspaceGrant[];
  allowed_classes?: string[];
}, token: string): Promise<RoleView> {
  return apiJson<RoleView>("/roles", {
    method: "POST",
    body: JSON.stringify(payload),
  }, token);
}

export function updateRole(
  id: number,
  payload: {
    name: string;
    description: string;
    permissions: string[];
    workspaces: WorkspaceGrant[];
    allowed_classes?: string[];
  },
  token: string,
): Promise<RoleView> {
  return apiJson<RoleView>(`/roles/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  }, token);
}

export async function deleteRole(id: number, token: string): Promise<void> {
  await apiFetch(`/roles/${id}`, { method: "DELETE" }, token);
}

export function listPermissionCatalog(): Promise<RolePermission[]> {
  return apiJson<RolePermission[]>("/permissions");
}

export function listUserRoles(userId: number): Promise<RoleView[]> {
  return apiJson<RoleView[]>(`/users/${userId}/roles`);
}

export async function assignUserRole(userId: number, roleId: number, token: string): Promise<void> {
  await apiFetch(`/users/${userId}/roles/${roleId}`, { method: "POST" }, token);
}

export async function unassignUserRole(userId: number, roleId: number, token: string): Promise<void> {
  await apiFetch(`/users/${userId}/roles/${roleId}`, { method: "DELETE" }, token);
}
