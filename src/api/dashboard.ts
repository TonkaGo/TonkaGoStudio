// Overview figures of the studio start page (everything the user may see).
import { apiJson } from "./client";

export interface DashboardCount {
  total: number;
  published: number;
}

export interface DashboardAssetType {
  type: string;
  count: number;
  bytes: number;
}

export interface DashboardElement {
  kind: "document" | "object" | "asset";
  id: number;
  name: string;
  path: string;
  type: string;
  published: boolean;
  updated_at: string;
}

export interface DashboardSchedule {
  kind: "document" | "object";
  id: number;
  path: string;
  action: "publish" | "unpublish";
  scheduled_at: string;
  failed: boolean;
}

/** A null count means the user may not see that figure. */
export interface DashboardOverview {
  documents: DashboardCount | null;
  objects: DashboardCount | null;
  assets: { total: number; bytes: number; by_type: DashboardAssetType[] } | null;
  classes: number | null;
  recent: DashboardElement[];
  schedules: DashboardSchedule[];
}

export function getDashboard(): Promise<DashboardOverview> {
  return apiJson<DashboardOverview>("/dashboard");
}
