// Classification store tab: reusable typed attribute definitions
// (groups of keys) assignable to object classes. Assignment
// materializes the keys as real class fields server-side.
import { useT } from "../../i18n";
import { useCallback, useEffect, useState } from "react";

import { apiJson } from "../../../api/client";
import { listClasses } from "../../../api/endpoints";
import type { Class } from "../../../api/types";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { StudioInput } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";

interface CsKey {
  id: number;
  group_id: number;
  key: string;
  name: string;
  type: string;
  options: string[];
  unit: string;
  description: string;
}

interface CsGroup {
  id: number;
  key: string;
  name: string;
  description: string;
  keys: CsKey[];
}

const KEY_TYPES = ["text", "select", "number", "boolean"] as const;

export function ClassificationTab() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [groups, setGroups] = useState<CsGroup[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedId, setSelectedId] = useState<number>(0);
  const [groupForm, setGroupForm] = useState({ key: "", name: "", description: "", editingId: 0 });
  const [keyForm, setKeyForm] = useState({ key: "", name: "", type: "text", optionsText: "", unit: "", description: "", editingId: 0 });
  const [assignClassId, setAssignClassId] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = groups.find((group) => group.id === selectedId) ?? null;

  const load = useCallback(async () => {
    try {
      const result = await apiJson<{ groups: CsGroup[] }>("/classifications");
      setGroups(result.groups ?? []);
      setSelectedId((current) => current || (result.groups?.[0]?.id ?? 0));
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
    void listClasses()
      .then((rows) => setClasses(rows))
      .catch(() => setClasses([]));
  }, [load]);

  const fail = (err: unknown) => pushErrorToast(messageOf(err));
  const succeed = () => {
    useToastStore.getState().push(t("classifications.saved"), "success");
    void load();
  };

  const saveGroup = async () => {
    setBusy(true);
    try {
      if (groupForm.editingId > 0) {
        await apiJson(`/classifications/groups/${groupForm.editingId}`, {
          method: "PUT",
          body: JSON.stringify({ name: groupForm.name, description: groupForm.description }),
        }, csrfToken ?? "");
      } else {
        await apiJson("/classifications/groups", {
          method: "POST",
          body: JSON.stringify({ key: groupForm.key, name: groupForm.name, description: groupForm.description }),
        }, csrfToken ?? "");
      }
      setGroupForm({ key: "", name: "", description: "", editingId: 0 });
      succeed();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const deleteGroup = async (group: CsGroup) => {
    if (!(await uiConfirm(t("classifications.delete_group_confirm"), { title: t("classifications.delete_group"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      await apiJson(`/classifications/groups/${group.id}`, { method: "DELETE" }, csrfToken ?? "");
      if (selectedId === group.id) setSelectedId(0);
      succeed();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const resetKeyForm = () => setKeyForm({ key: "", name: "", type: "text", optionsText: "", unit: "", description: "", editingId: 0 });

  const saveKey = async () => {
    if (!selected) return;
    setBusy(true);
    const options = keyForm.optionsText.split("\n").map((line) => line.trim()).filter(Boolean);
    try {
      if (keyForm.editingId > 0) {
        await apiJson(`/classifications/keys/${keyForm.editingId}`, {
          method: "PUT",
          body: JSON.stringify({ name: keyForm.name, type: keyForm.type, options, unit: keyForm.unit, description: keyForm.description }),
        }, csrfToken ?? "");
      } else {
        await apiJson(`/classifications/groups/${selected.id}/keys`, {
          method: "POST",
          body: JSON.stringify({ key: keyForm.key, name: keyForm.name, type: keyForm.type, options, unit: keyForm.unit, description: keyForm.description }),
        }, csrfToken ?? "");
      }
      resetKeyForm();
      succeed();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const deleteKey = async (key: CsKey) => {
    if (!(await uiConfirm(t("classifications.delete_key"), { title: t("classifications.delete_key"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      await apiJson(`/classifications/keys/${key.id}`, { method: "DELETE" }, csrfToken ?? "");
      if (keyForm.editingId === key.id) resetKeyForm();
      succeed();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const assign = async (assignMode: boolean) => {
    if (!selected || !assignClassId) return;
    setBusy(true);
    try {
      await apiJson(`/classifications/groups/${selected.id}/${assignMode ? "assign" : "unassign"}`, {
        method: "POST",
        body: JSON.stringify({ class_id: Number(assignClassId) }),
      }, csrfToken ?? "");
      succeed();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings-tab">
      <h2>{t("classifications.title")}</h2>
      <section>
        <h3>{t("classifications.groups")}</h3>
        {groups.length === 0 && <p className="hint">{t("classifications.empty")}</p>}
        <div className="classification-groups">
          {groups.map((group) => (
            <div key={group.id} className={group.id === selectedId ? "classification-group selected" : "classification-group"}>
              <button type="button" onClick={() => setSelectedId(group.id)}>
                <strong>{group.name}</strong> <span className="hint">({group.key})</span>
              </button>
              <button
                type="button"
                aria-label={t("classifications.edit_group")}
                onClick={() => setGroupForm({ key: group.key, name: group.name, description: group.description, editingId: group.id })}
              >
                <Icon name="edit" aria-hidden />
              </button>
              <button type="button" aria-label={t("classifications.delete_group")} onClick={() => void deleteGroup(group)}>
                <Icon name="delete" aria-hidden />
              </button>
            </div>
          ))}
        </div>
        <form
          className="classification-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveGroup();
          }}
        >
          <h4>{groupForm.editingId > 0 ? t("classifications.edit_group") : t("classifications.new_group")}</h4>
          {groupForm.editingId === 0 && (
            <label>
              {t("classifications.key_col")}
              <StudioInput value={groupForm.key} required onChange={(event) => setGroupForm({ ...groupForm, key: event.target.value })} />
            </label>
          )}
          <label>
            {t("classifications.name_col")}
            <StudioInput value={groupForm.name} required onChange={(event) => setGroupForm({ ...groupForm, name: event.target.value })} />
          </label>
          <label>
            {t("classifications.description")}
            <StudioInput value={groupForm.description} onChange={(event) => setGroupForm({ ...groupForm, description: event.target.value })} />
          </label>
          <div>
            <button type="submit" disabled={busy}>{t("common.save")}</button>
            {groupForm.editingId > 0 && (
              <button type="button" onClick={() => setGroupForm({ key: "", name: "", description: "", editingId: 0 })}>
                {t("common.cancel")}
              </button>
            )}
          </div>
        </form>
      </section>
      {selected && (
        <section>
          <h3>{t("classifications.keys")}: {selected.name}</h3>
          <table className="grid-table">
            <thead>
              <tr>
                <th>{t("classifications.key_col")}</th>
                <th>{t("classifications.name_col")}</th>
                <th>{t("classifications.type_col")}</th>
                <th>{t("classifications.options_col")}</th>
                <th>{t("classifications.unit_col")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {selected.keys.map((key) => (
                <tr key={key.id}>
                  <td>{key.key}</td>
                  <td>{key.name}</td>
                  <td>{t(`classifications.type_${key.type}`)}</td>
                  <td>{key.options.join(", ")}</td>
                  <td>{key.unit}</td>
                  <td>
                    <button
                      type="button"
                      aria-label={t("classifications.edit_key")}
                      onClick={() => setKeyForm({
                        key: key.key, name: key.name, type: key.type,
                        optionsText: key.options.join("\n"), unit: key.unit, description: key.description, editingId: key.id,
                      })}
                    >
                      <Icon name="edit" aria-hidden />
                    </button>
                    <button type="button" aria-label={t("classifications.delete_key")} onClick={() => void deleteKey(key)}>
                      <Icon name="delete" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form
            className="classification-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveKey();
            }}
          >
            <h4>{keyForm.editingId > 0 ? t("classifications.edit_key") : t("classifications.new_key")}</h4>
            {keyForm.editingId === 0 && (
              <label>
                {t("classifications.key_col")}
                <StudioInput value={keyForm.key} required onChange={(event) => setKeyForm({ ...keyForm, key: event.target.value })} />
              </label>
            )}
            <label>
              {t("classifications.name_col")}
              <StudioInput value={keyForm.name} required onChange={(event) => setKeyForm({ ...keyForm, name: event.target.value })} />
            </label>
            <label>
              {t("classifications.type_col")}
              <StudioSelect
                value={keyForm.type}
                options={KEY_TYPES.map((type) => ({ value: type, label: t(`classifications.type_${type}`) }))}
                onChange={(value) => setKeyForm({ ...keyForm, type: value })}
              />
            </label>
            {keyForm.type === "select" && (
              <label>
                {t("classifications.options_col")}
                <textarea value={keyForm.optionsText} rows={4} onChange={(event) => setKeyForm({ ...keyForm, optionsText: event.target.value })} />
                <span className="hint">{t("classifications.options_hint")}</span>
              </label>
            )}
            <label>
              {t("classifications.unit_col")}
              <StudioInput value={keyForm.unit} onChange={(event) => setKeyForm({ ...keyForm, unit: event.target.value })} />
            </label>
            <label>
              {t("classifications.description")}
              <StudioInput value={keyForm.description} onChange={(event) => setKeyForm({ ...keyForm, description: event.target.value })} />
            </label>
            <div>
              <button type="submit" disabled={busy}>{t("common.save")}</button>
              {keyForm.editingId > 0 && (
                <button type="button" onClick={resetKeyForm}>{t("common.cancel")}</button>
              )}
            </div>
          </form>
          <section>
            <h4>{t("classifications.assign")}</h4>
            <div className="classification-assign">
              <StudioSelect
                value={assignClassId}
                options={[
                  { value: "", label: t("classifications.class") },
                  ...classes.map((row) => ({ value: String(row.id), label: row.name })),
                ]}
                onChange={setAssignClassId}
              />
              <button type="button" disabled={busy || !assignClassId} onClick={() => void assign(true)}>
                {t("classifications.assign")}
              </button>
              <button type="button" disabled={busy || !assignClassId} onClick={() => void assign(false)}>
                {t("classifications.unassign")}
              </button>
            </div>
          </section>
        </section>
      )}
      {!selected && groups.length > 0 && <p className="hint">{t("classifications.select_group")}</p>}
    </div>
  );
}
