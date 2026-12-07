import { useEffect, useState } from "react";

import { apiFetch, apiJson } from "../../api/client";
import { useAuthStore } from "../auth/authStore";
import { notifyTreeChanged } from "../tree/SidebarSection";
import { useOpenTab } from "../workspace/tabRoutes";
import { useTabsStore } from "../workspace/tabsStore";
import { messageOf } from "./messages";

interface ThumbnailConfigRow {
  id: number;
  name: string;
  width: number;
  height: number;
  mode: string;
  format: string;
  quality: number;
  high_resolution?: number;
}

interface Props {
  configRef: number | string;
}

const emptyConfig = (): ThumbnailConfigRow => ({
  id: 0,
  name: "",
  width: 400,
  height: 300,
  mode: "focus",
  format: "auto",
  quality: 82,
  high_resolution: 1,
});

export function ThumbnailsTab({ configRef }: Props) {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const forceClose = useTabsStore((state) => state.forceClose);
  const [configs, setConfigs] = useState<ThumbnailConfigRow[]>([]);
  const [draft, setDraft] = useState<ThumbnailConfigRow>(emptyConfig);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isNew = String(configRef) === "new";
  const selected = configs.find((config) => config.id === Number(configRef));

  const load = () => {
    void apiJson<ThumbnailConfigRow[]>("/thumbnails")
      .then(setConfigs)
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(load, []);

  const patchRow = (id: number, patch: Partial<ThumbnailConfigRow>) => {
    setConfigs((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/thumbnails", { method: "POST", body: JSON.stringify(draft) }, csrfToken ?? "");
      setNotice(`Konfiguration „${draft.name}“ angelegt.`);
      setDraft(emptyConfig());
      load();
      notifyTreeChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const update = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/thumbnails/${selected.id}`, {
        method: "PUT",
        body: JSON.stringify({
          width: selected.width,
          height: selected.height,
          mode: selected.mode,
          format: selected.format,
          quality: selected.quality,
          high_resolution: selected.high_resolution ?? 1,
        }),
      }, csrfToken ?? "");
      setNotice(`Konfiguration „${selected.name}“ gespeichert.`);
      load();
      notifyTreeChanged();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/thumbnails/${selected.id}`, { method: "DELETE" }, csrfToken ?? "");
      notifyTreeChanged();
      openTab({ kind: "thumbnails", title: "Thumbnails", ref: 0 });
      forceClose(activeKey);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const patchDraft = (patch: Partial<ThumbnailConfigRow>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <div className="thumbnails-tab">
      <h2>{isNew ? "Neue Thumbnail-Konfiguration" : selected ? selected.name : "Thumbnail-Konfigurationen"}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <p className="hint">
        Modus „focus“ schneidet um den Fokuspunkt des Bildes zu (im Asset-Tab unter „Bild bearbeiten“ setzen),
        „fit“ skaliert einhaltend, „stretch“ verzerrt auf die Zielgröße.
      </p>
      {isNew ? (
        <ThumbnailConfigForm config={draft} busy={busy} onChange={patchDraft} onSave={() => void create()} />
      ) : selected ? (
        <>
          <ThumbnailConfigForm
            config={selected}
            busy={busy}
            onChange={(patch) => patchRow(selected.id, patch)}
            onSave={() => void update()}
            saveLabel="Speichern"
          />
          <button type="button" disabled={busy} onClick={() => void remove()}>
            Löschen
          </button>
        </>
      ) : (
        <p>Wähle links eine Konfiguration aus oder lege eine neue an.</p>
      )}
    </div>
  );
}

function ThumbnailConfigForm({
  config,
  busy,
  onChange,
  onSave,
  saveLabel = "Anlegen",
}: {
  config: ThumbnailConfigRow;
  busy: boolean;
  onChange: (patch: Partial<ThumbnailConfigRow>) => void;
  onSave: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="user-form thumbnail-config-form">
      <label>
        Name
        <input value={config.name} disabled={config.id > 0} onChange={(event) => onChange({ name: event.target.value })} />
      </label>
      <label>
        Breite
        <input type="number" value={config.width} onChange={(event) => onChange({ width: Number(event.target.value) })} />
      </label>
      <label>
        Höhe
        <input type="number" value={config.height} onChange={(event) => onChange({ height: Number(event.target.value) })} />
      </label>
      <label>
        Modus
        <select value={config.mode} onChange={(event) => onChange({ mode: event.target.value })}>
          <option value="focus">focus</option>
          <option value="fit">fit</option>
          <option value="stretch">stretch</option>
        </select>
      </label>
      <label>
        Format
        <select value={config.format} onChange={(event) => onChange({ format: event.target.value })}>
          <option value="auto">auto (webp, Fallback jpeg)</option>
          <option value="jpeg">jpeg</option>
          <option value="png">png</option>
          <option value="webp">webp</option>
        </select>
      </label>
      <label>
        Qualität
        <input type="number" value={config.quality} onChange={(event) => onChange({ quality: Number(event.target.value) })} />
      </label>
      <label>
        Auflösung
        <select
          value={String(config.high_resolution ?? 1)}
          onChange={(event) => onChange({ high_resolution: Number(event.target.value) })}
        >
          <option value="0.5">0,5x</option>
          <option value="1">1x</option>
          <option value="1.5">1,5x</option>
          <option value="2">2x (Retina)</option>
          <option value="3">3x</option>
        </select>
      </label>
      <div className="actions">
        <button type="button" disabled={busy || (config.id === 0 && !config.name)} onClick={onSave}>
          {busy ? "Speichern …" : saveLabel}
        </button>
      </div>
    </div>
  );
}
