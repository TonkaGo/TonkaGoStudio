// Recycle bin tab of the Verwaltungsbereich (editor-style): deleted
// elements with restore to the original path and permanent purge.
import { useEffect, useState } from "react";

import { apiFetch, apiJson } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";

interface RecycleBinRow {
  id: number;
  element_kind: string;
  element_id: number;
  path: string;
  key_name: string;
  element_type: string;
  deleted_by?: string;
  deleted_at: string;
}

const KIND_LABELS: Record<string, string> = {
  document: "Seite",
  asset: "Asset",
  object: "Objekt",
};

export function RecycleBinTab() {
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [entries, setEntries] = useState<RecycleBinRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    void apiJson<RecycleBinRow[]>("/recyclebin")
      .then(setEntries)
      .catch((err) => setError(messageOf(err)));
  };

  useEffect(load, []);

  const restore = async (row: RecycleBinRow) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const restored = await apiJson<RecycleBinRow>(`/recyclebin/${row.id}/restore`, { method: "POST" }, csrfToken ?? "");
      setNotice(`„${restored.path}“ wiederhergestellt.`);
      load();
      window.dispatchEvent(new CustomEvent("tonkago:tree-changed"));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const purge = async (row: RecycleBinRow) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/recyclebin/${row.id}`, { method: "DELETE" }, csrfToken ?? "");
      setNotice(`„${row.path}“ endgültig gelöscht.`);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="recyclebin-tab">
      <h2>Papierkorb</h2>
      <p className="hint">Gelöschte Elemente können an ihren ursprünglichen Pfad zurückkehren, solange der Pfad frei ist.</p>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <table>
        <thead>
          <tr>
            <th>Element</th>
            <th>Pfad</th>
            <th>Gelöscht von</th>
            <th>Am</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {entries.map((row) => (
            <tr key={row.id}>
              <td>
                {KIND_LABELS[row.element_kind] ?? row.element_kind} · {row.key_name}
                {row.element_type && <small> ({row.element_type})</small>}
              </td>
              <td>{row.path}</td>
              <td>{row.deleted_by || "system"}</td>
              <td>{new Date(row.deleted_at).toLocaleString("de-DE")}</td>
              <td>
                <div className="actions">
                  <button type="button" disabled={busy} onClick={() => void restore(row)}>
                    Wiederherstellen
                  </button>
                  <button type="button" className="danger" disabled={busy} onClick={() => void purge(row)}>
                    Endgültig löschen
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {entries.length === 0 && (
            <tr>
              <td colSpan={5} className="grid-empty">
                Der Papierkorb ist leer.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {entries.length === 0 && <Icon name="delete" />}
    </div>
  );
}
