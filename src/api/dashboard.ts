// Overview figures of the studio start page (everything the user may see).
import { apiJson } from "./client";

interface DashboardCount {
  total: number;
  published: number;
}

interface DashboardAssetType {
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

interface DashboardSchedule {
  kind: "document" | "object";
  id: number;
  path: string;
  action: "publish" | "unpublish";
  scheduled_at: string;
  failed: boolean;
}

/** A card a bundle adds to the dashboard (declarative, no bundle JS). */
interface DashboardWidget {
  key: string;
  title: string;
  icon?: string;
  /** Admin route the card opens (e.g. a bundle page). */
  link?: string;
  stats?: { label: string; value: string; sub?: string }[];
  items?: { title: string; subtitle?: string; value?: string }[];
}

/** A null count means the user may not see that figure. */
export interface DashboardOverview {
  documents: DashboardCount | null;
  objects: DashboardCount | null;
  assets: { total: number; bytes: number; by_type: DashboardAssetType[] } | null;
  classes: number | null;
  recent: DashboardElement[];
  schedules: DashboardSchedule[];
  widgets: DashboardWidget[];
}

export function getDashboard(): Promise<DashboardOverview> {
  return apiJson<DashboardOverview>("/dashboard");
}

/** Database size and server load; administrators only. */
export interface ServerStats {
  database: { bytes: number; tables: { name: string; bytes: number }[] };
  /** null where the core cannot read the machine (other systems than Linux). */
  system: {
    app_memory_bytes: number;
    memory_total_bytes: number;
    memory_free_bytes: number;
    app_cpu_percent: number;
    cpu_percent: number;
    cores: number;
    disk_total_bytes: number;
    disk_free_bytes: number;
    app_disk_bytes?: number | null;
  } | null;
  /** Missing or null when the update script has not reported any backups. */
  backups?: { bytes: number; count: number; measured_at: string } | null;
}

export function getServerStats(): Promise<ServerStats> {
  return apiJson<ServerStats>("/dashboard/server");
}

/** A newer version of the core, the studio or a bundle; administrators only. */
export interface AvailableUpdate {
  part: string;
  name: string;
  installed: string;
  version: string;
  /** This version closes a known security hole. */
  security: boolean;
}

export function getUpdates(): Promise<AvailableUpdate[]> {
  return apiJson<AvailableUpdate[]>("/dashboard/updates");
}

/** An installed part of this server and whether it is current. */
export interface PartVersion {
  part: string;
  name: string;
  installed: string;
  /** "unknown" is a part that the public list does not name. */
  status: "current" | "update" | "security" | "unknown";
  /** The newer version, if there is one. */
  version?: string;
}

export interface InstalledVersions {
  /** False when the server does not look for newer versions. */
  checked: boolean;
  parts: PartVersion[];
}

export function getVersions(): Promise<InstalledVersions> {
  return apiJson<InstalledVersions>("/dashboard/versions");
}
