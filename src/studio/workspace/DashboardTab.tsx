// Dashboard of the TonkaGo-Studio: overview figures, recent activity,
// upcoming schedules, newest notes and quick actions. Every figure comes
// from /dashboard and already respects the user's rights.
import { useEffect, useState } from "react";

import { getDashboard, type DashboardElement, type DashboardOverview } from "../../api/dashboard";
import { listNotesOverview, type ElementNoteEntry } from "../../api/elements";
import { useAuthStore } from "../auth/authStore";
import { formatSize } from "../features/assets/assetDisplay";
import { useT } from "../i18n";
import { Icon } from "../ui/Icon";
import { useOpenTab } from "./tabRoutes";

const KIND_ICONS: Record<string, string> = { document: "description", object: "category", asset: "photo_library" };
const ASSET_TYPE_ORDER = ["image", "video", "document", "audio", "other"];

/** "vor 5 Minuten" / "in 2 Stunden" in the user's language. */
function relativeTime(iso: string, locale: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  const formatter = new Intl.RelativeTimeFormat(locale || undefined, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(diff) >= size) return formatter.format(Math.round(diff / size), unit);
  }
  return formatter.format(0, "minute");
}

function lastSegment(path: string): string {
  return path.split("/").filter(Boolean).pop() || path;
}

interface StatCardProps {
  icon: string;
  label: string;
  value: string;
  sub?: string;
  onClick?: () => void;
}

function StatCard({ icon, label, value, sub, onClick }: StatCardProps) {
  const body = (
    <>
      <span className="dashboard-stat-icon"><Icon name={icon} aria-hidden /></span>
      <span className="dashboard-stat-body">
        <span className="dashboard-stat-label">{label}</span>
        <strong className="dashboard-stat-value">{value}</strong>
        {sub && <span className="dashboard-stat-sub">{sub}</span>}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" className="dashboard-stat is-link" onClick={onClick}>{body}</button>
  ) : (
    <div className="dashboard-stat">{body}</div>
  );
}

export function DashboardTab() {
  const t = useT();
  const openTab = useOpenTab();
  const user = useAuthStore((state) => state.user);
  const locale = user?.language ?? "";
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState<ElementNoteEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    getDashboard()
      .then((result) => !cancelled && setOverview(result))
      .catch(() => !cancelled && setFailed(true));
    listNotesOverview()
      .then((result) => !cancelled && setNotes(result.slice(0, 5)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const openElement = (element: { kind: DashboardElement["kind"]; id: number; path: string }, panel?: string) =>
    openTab({ kind: element.kind, ref: element.id, title: lastSegment(element.path), panel });

  const assetTypes = overview?.assets?.by_type
    ? [...overview.assets.by_type].sort((a, b) => ASSET_TYPE_ORDER.indexOf(a.type) - ASSET_TYPE_ORDER.indexOf(b.type))
    : [];
  const assetBytes = overview?.assets?.bytes ?? 0;
  const typeLabel = (type: string) => {
    const key = `dashboard.asset_type_${type}`;
    const label = t(key);
    return label === key ? type : label;
  };

  return (
    <div className="dashboard">
      <header className="dashboard-head">
        <div>
          <h2>{t("dashboard.greeting", { name: user?.display_name || user?.username || "" })}</h2>
          <p className="dashboard-hint">{new Date().toLocaleDateString(locale || undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        <div className="dashboard-actions">
          {user?.is_admin && (
            <button type="button" onClick={() => openTab({ kind: "class", title: t("classes.new"), ref: 0 })}>
              <Icon name="add" aria-hidden /> {t("dashboard.create_class")}
            </button>
          )}
          <button type="button" onClick={() => openTab({ kind: "object", title: t("objects.new"), ref: 0 })}>
            <Icon name="add" aria-hidden /> {t("tree.create_object")}
          </button>
          <button type="button" onClick={() => openTab({ kind: "asset-grid", title: t("layout.nav_assets"), ref: 0 })}>
            <Icon name="upload" aria-hidden /> {t("layout.nav_assets")}
          </button>
        </div>
      </header>

      {failed && <p className="dashboard-hint">{t("dashboard.load_failed")}</p>}

      <div className="dashboard-stats">
        {overview?.documents && (
          <StatCard
            icon="description"
            label={t("dashboard.documents")}
            value={String(overview.documents.total)}
            sub={t("dashboard.published_count", { count: overview.documents.published })}
          />
        )}
        {overview?.objects && (
          <StatCard
            icon="category"
            label={t("dashboard.objects")}
            value={String(overview.objects.total)}
            sub={t("dashboard.published_count", { count: overview.objects.published })}
            onClick={() => openTab({ kind: "object-grid", title: t("objects.grid_title"), ref: 0 })}
          />
        )}
        {overview?.assets && (
          <StatCard
            icon="photo_library"
            label={t("dashboard.assets")}
            value={String(overview.assets.total)}
            sub={formatSize(assetBytes)}
            onClick={() => openTab({ kind: "asset-grid", title: t("layout.nav_assets"), ref: 0 })}
          />
        )}
        {overview?.classes != null && (
          <StatCard
            icon="schema"
            label={t("dashboard.classes_title")}
            value={String(overview.classes)}
            onClick={() => openTab({ kind: "class-list", title: t("classes.list_title"), ref: 0 })}
          />
        )}
      </div>

      <div className="dashboard-grid">
        <section className="dashboard-panel">
          <h3><Icon name="history" aria-hidden /> {t("dashboard.recent")}</h3>
          {overview && overview.recent.length === 0 && <p className="dashboard-hint">{t("dashboard.recent_empty")}</p>}
          <ul className="dashboard-list">
            {(overview?.recent ?? []).map((element) => (
              <li key={`${element.kind}-${element.id}`}>
                <button type="button" onClick={() => openElement(element)}>
                  <span className="dashboard-list-icon"><Icon name={KIND_ICONS[element.kind] ?? "description"} aria-hidden /></span>
                  <span className="dashboard-list-text">
                    <strong>{element.name}</strong>
                    <small>{element.path}</small>
                  </span>
                  {element.kind !== "asset" && (
                    <span className={`studio-pill${element.published ? " is-success" : ""}`}>
                      {element.published ? t("dashboard.published") : t("dashboard.draft")}
                    </span>
                  )}
                  <time dateTime={element.updated_at}>{relativeTime(element.updated_at, locale)}</time>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="dashboard-side">
          <section className="dashboard-panel">
            <h3><Icon name="schedule" aria-hidden /> {t("dashboard.schedules")}</h3>
            {overview && overview.schedules.length === 0 && <p className="dashboard-hint">{t("dashboard.schedules_empty")}</p>}
            <ul className="dashboard-list">
              {(overview?.schedules ?? []).map((schedule) => (
                <li key={`${schedule.kind}-${schedule.id}-${schedule.scheduled_at}`}>
                  <button type="button" onClick={() => openElement(schedule, "extras")}>
                    <span className="dashboard-list-icon"><Icon name={schedule.action === "publish" ? "publish" : "unpublished"} aria-hidden /></span>
                    <span className="dashboard-list-text">
                      <strong>{lastSegment(schedule.path)}</strong>
                      <small>{schedule.action === "publish" ? t("dashboard.will_publish") : t("dashboard.will_unpublish")}</small>
                    </span>
                    <time dateTime={schedule.scheduled_at} className={schedule.failed ? "is-danger" : ""}>
                      {schedule.failed ? t("dashboard.schedule_failed") : relativeTime(schedule.scheduled_at, locale)}
                    </time>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="dashboard-panel">
            <h3><Icon name="sticky_note_2" aria-hidden /> {t("dashboard.notes")}</h3>
            {notes.length === 0 && <p className="dashboard-hint">{t("dashboard.notes_empty")}</p>}
            <ul className="dashboard-list">
              {notes.map((note) => (
                <li key={note.id}>
                  <button type="button" onClick={() => openElement({ kind: note.element_kind as DashboardElement["kind"], id: note.element_id, path: note.path }, "notizen")}>
                    <span className="dashboard-list-icon"><Icon name="sticky_note_2" aria-hidden /></span>
                    <span className="dashboard-list-text">
                      <strong>{note.title || lastSegment(note.path)}</strong>
                      <small>{note.path}</small>
                    </span>
                    <time dateTime={note.created_at}>{relativeTime(note.created_at, locale)}</time>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="ghost dashboard-more" onClick={() => openTab({ kind: "notes", title: t("notes.overview_title"), ref: 0 })}>
              {t("dashboard.all_notes")}
            </button>
          </section>
        </div>
      </div>

      {(overview?.widgets ?? []).map((widget) => (
        <section className="dashboard-panel" key={widget.key}>
          <h3>
            <Icon name={widget.icon || "widgets"} aria-hidden /> {widget.title}
            {widget.link && (
              <button
                type="button"
                className="ghost dashboard-widget-open"
                onClick={() => openTab({ kind: "plugin", ref: widget.link ?? "", title: widget.title })}
              >
                {t("common.open")}
              </button>
            )}
          </h3>
          {(widget.stats ?? []).length > 0 && (
            <div className="dashboard-stats">
              {(widget.stats ?? []).map((stat) => (
                <div className="dashboard-stat" key={stat.label}>
                  <span className="dashboard-stat-body">
                    <span className="dashboard-stat-label">{stat.label}</span>
                    <strong className="dashboard-stat-value">{stat.value}</strong>
                    {stat.sub && <span className="dashboard-stat-sub">{stat.sub}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
          {(widget.items ?? []).length > 0 && (
            <ul className="dashboard-list">
              {(widget.items ?? []).map((item, index) => (
                <li key={`${item.title}-${index}`}>
                  <div className="dashboard-list-row">
                    <span className="dashboard-list-text">
                      <strong>{item.title}</strong>
                      {item.subtitle && <small>{item.subtitle}</small>}
                    </span>
                    {item.value && <time>{item.value}</time>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {overview?.assets && assetBytes > 0 && (
        <section className="dashboard-panel">
          <h3><Icon name="storage" aria-hidden /> {t("dashboard.storage")}</h3>
          <div className="dashboard-bar" role="img" aria-label={t("dashboard.storage")}>
            {assetTypes.map((item) => (
              <span
                key={item.type}
                className={`dashboard-bar-part is-${item.type}`}
                style={{ width: `${Math.max((item.bytes / assetBytes) * 100, 0.5)}%` }}
                title={`${typeLabel(item.type)}: ${formatSize(item.bytes)}`}
              />
            ))}
          </div>
          <ul className="dashboard-legend">
            {assetTypes.map((item) => (
              <li key={item.type}>
                <span className={`dashboard-swatch is-${item.type}`} aria-hidden />
                {typeLabel(item.type)} <strong>{formatSize(item.bytes)}</strong> <small>({item.count})</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="dashboard-hint">{t("dashboard.hint")}</p>
    </div>
  );
}
