import { useEffect, useState } from "react";
import { listDocumentChildren, listDocumentVersions, type Document } from "../../../api/documents";
import { addElementSchedule, listElementSchedules } from "../../../api/elements";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { Modal } from "../../ui/Modal";
import { StudioButton } from "../../ui/StudioButton";
import { uiConfirm } from "../../ui/dialogs";
import { StudioCheckbox } from "../../ui/StudioFormElements";

export function StageChildren({ parent }: { parent: Document }) {
  const [children, setChildren] = useState<Document[]>([]);
  useEffect(() => {
    let active = true;
    void listDocumentChildren(parent.id).then(items => {
      if (active) setChildren(items.filter(row => row.site_id === parent.site_id));
    }).catch(() => { if (active) setChildren([]); });
    return () => { active = false; };
  }, [parent.id, parent.site_id]);
  return <StagePages pages={children} />;
}

export function StagePages({ pages }: { pages: Document[] }) {
  const t = useT();
  const csrf = useAuthStore(s => s.csrfToken);
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [versions, select] = useState<Record<number, number>>({});
  const [errors, issue] = useState<Record<number, string>>({});
  const [done, complete] = useState<Record<number, string>>({});
  const candidates = pages.filter(p => p.type === "document" && !p.locked);
  if (!csrf || !candidates.length) return null;
  const selected = candidates.filter(p => versions[p.id] && !done[p.id]);
  const toggle = async (id: number) => {
    issue(previous => ({ ...previous, [id]: "" }));
    if (versions[id]) { select(previous => ({ ...previous, [id]: 0 })); return; }
    setBusy(true);
    try {
      const saved = await listDocumentVersions(id);
      const latest = Math.max(...saved.map(v => v.number));
      if (!(latest > 0)) throw new Error(t("schedule.version_required"));
      select(previous => ({ ...previous, [id]: latest }));
    } catch (err) { issue(previous => ({ ...previous, [id]: messageOf(err) })); }
    finally { setBusy(false); }
  };
  const time = new Date(when);
  const schedule = async () => {
    if (!selected.length || !(time.getTime() > Date.now())) return;
    const review = selected.map(p => p.path + " · #" + versions[p.id]).join("\n");
    if (!await uiConfirm(time.toLocaleString() + "\n" + review, { title: t("schedule.batch"), confirmLabel: t("schedule.batch") })) return;
    setBusy(true);
    try {
      for (const { id } of selected) {
        try {
          const input = { action: "publish_version" as const, scheduled_at: time.toISOString(), version_number: versions[id] };
          const existing = await listElementSchedules("document", id);
          if (existing.some(row => Date.parse(row.scheduled_at) === time.getTime())) throw new Error(t("schedule.datetime_column") + " · " + time.toLocaleString());
          if (time.getTime() <= Date.now()) throw new Error(t("schedule.datetime_column"));
          await addElementSchedule(csrf, "document", id, input);
          complete(previous => ({ ...previous, [id]: time.toLocaleString() }));
          issue(previous => ({ ...previous, [id]: "" }));
        } catch (err) { issue(previous => ({ ...previous, [id]: messageOf(err) })); }
      }
    } finally { setBusy(false); }
  };
  return <>
    <StudioButton icon="schedule" onClick={() => setOpen(true)}>{t("schedule.batch")}</StudioButton>
    {open && <Modal title={t("schedule.batch")} closeDisabled={busy} dismissOnBackdrop={false}
      onClose={() => { if (!busy) { setOpen(false); select({}); complete({}); issue({}); setWhen(""); } }}
      footer={<StudioButton variant="primary" disabled={busy || !selected.length || !(time.getTime() > Date.now())} onClick={() => void schedule()}>
        {t("schedule.batch")} ({selected.length})
      </StudioButton>}>
      <p>{t("schedule.batch_warning")}</p>
      <p>{t("schedule.datetime_column")} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
      <DateTimePicker mode="datetime" value={when} onChange={setWhen} disabled={busy} ariaLabel={t("schedule.datetime_column")} />
      <div className="schedule-page-list">
      {candidates.map(p => <div key={p.id}>
        <label className="settings-check">
          <StudioCheckbox disabled={busy || !!done[p.id]} checked={!!versions[p.id]} onChange={() => void toggle(p.id)} />
          <span>{p.path}</span> {versions[p.id] ? <span className="studio-pill">#{versions[p.id]}</span> : null}
        </label>
        {errors[p.id] && <p role="alert">{errors[p.id]}</p>}
        {done[p.id] && <p role="status">{t("schedule.saved")} {done[p.id]}</p>}
      </div>)}
      </div>
    </Modal>}
  </>;
}
