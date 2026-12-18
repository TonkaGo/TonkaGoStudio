import { apiFetch, apiJson } from "./client";

/** A named route: a URL pattern that renders a document or a controller/view. */
export interface StaticRoute {
  id: number;
  site_id: number | null;
  name: string;
  pattern: string;
  variables: string;
  reverse: string;
  document_id: number | null;
  document_path: string;
  controller: string;
  view: string;
  priority: number;
  created_at: string;
  updated_at: string;
}

export type StaticRouteInput = Omit<StaticRoute, "id" | "document_path" | "created_at" | "updated_at">;

export function listRoutes(): Promise<StaticRoute[]> {
  return apiJson<{ routes: StaticRoute[] }>("/routes").then((data) => data.routes);
}

export function createRoute(csrfToken: string, input: StaticRouteInput): Promise<StaticRoute> {
  return apiJson<StaticRoute>("/routes", { method: "POST", body: JSON.stringify(input) }, csrfToken);
}

export function updateRoute(csrfToken: string, id: number, input: StaticRouteInput): Promise<StaticRoute> {
  return apiJson<StaticRoute>(`/routes/${id}`, { method: "PUT", body: JSON.stringify(input) }, csrfToken);
}

export async function deleteRoute(csrfToken: string, id: number): Promise<void> {
  await apiFetch(`/routes/${id}`, { method: "DELETE" }, csrfToken);
}
