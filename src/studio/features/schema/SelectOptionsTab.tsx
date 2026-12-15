// Select options tab (ReferenceCMS-style master/detail): "Allgemein"
// (key, title, group, administrators only), the options table
// (display name / value / actions, inline editable like the
// elements PropertiesTable) and the usages table (class fields
// referencing this list via options_provider). Built from the
// studio's existing pieces: modal-form fields, grid-table,
// ActionFooter, settings-check.
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import {
  createSelectOption,
  deleteSelectOption,
  listSelectOptionUsage,
  listSelectOptions,
  updateSelectOption,
  type SelectOptionEntry,
  type SelectOptionUsage,
} from "../../../api/selectoptions";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { messageOf } from "../../shared/messages";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { uiConfirm } from "../../ui/dialogs";
import { StudioCheckbox, StudioInput } from "../../ui/StudioFormElements";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { ActionFooter } from "../../ui/ActionFooter";
import { Icon } from "../../ui/Icon";

interface Props {
  listKey: string; // empty string creates a new list
}

export function SelectOptionsTab({ listKey }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const activeKey = useTabsStore((state) => state.activeKey) ?? "";
  const setDirty = useTabsStore((state) => state.setDirty);
  const forceClose = useTabsStore((state) => state.forceClose);

  const isNew = listKey === "" || listKey === "new";
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [groupName, setGroupName] = useState("");
  const [adminOnly, setAdminOnly] = useState(false);
  const [entries, setEntries] = useState<SelectOptionEntry[]>([{ value: "", label: "" }]);
  const [editing, setEditing] = useState<number | null>(isNew ? 0 : null);
  const [usage, setUsage] = useState<SelectOptionUsage[]>([]);
  const [busy, setBusy] = useState(false);

  const touch = () => setDirty(activeKey, true);

  const loadCurrent = () => {
    if (isNew) {
      setKey("");
      setTitle("");
      setGroupName("");
      setAdminOnly(false);
      setEntries([{ value: "", label: "" }]);
      setEditing(0);
      setUsage([]);
      return;
    }
    void listSelectOptions()
      .then((lists) => {
        const found = lists.find((candidate) => candidate.key === listKey);
        if (found) {
          setKey(found.key);
          setTitle(found.title);
          setGroupName(found.group_name ?? "");
          setAdminOnly(!!found.admin_only);
          setEntries(found.options.length > 0 ? found.options : [{ value: "", label: "" }]);
          setEditing(null);
        }
      })
      .catch((err) => pushErrorToast(messageOf(err)));
    void listSelectOptionUsage(listKey)
      .then(setUsage)
      .catch(() => setUsage([]));
  };

  useEffect(() => {
    loadCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, isNew]);

  const patchEntry = (index: number, patch: Partial<SelectOptionEntry>) => {
    setEntries((current) => current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
    touch();
  };

  const save = async () => {
    setBusy(true);
    try {
      const cleaned = entries
        .map((entry) => ({ value: entry.value.trim(), label: entry.label.trim() }))
        .filter((entry) => entry.value !== "" || entry.label !== "");
      if (isNew) {
        const created = await createSelectOption(csrfToken ?? "", {
          key: key.trim(), title, group_name: groupName, admin_only: adminOnly, options: cleaned,
        });
        useToastStore.getState().push(t("selectoptions.created", { name: created.title || created.key }), "success");
        setDirty(activeKey, false);
        openTab({ kind: "selectoptions", title: created.title || created.key, ref: created.key });
        notifyTreeChanged();
        forceClose(activeKey);
      } else {
        await updateSelectOption(csrfToken ?? "", listKey, {
          title, group_name: groupName, admin_only: adminOnly, options: cleaned,
        });
        useToastStore.getState().push(t("selectoptions.saved"), "success");
        setDirty(activeKey, false);
        notifyTreeChanged();
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await uiConfirm(t("selectoptions.delete_confirm", { name: title || listKey })))) {
      return;
    }
    setBusy(true);
    try {
      await deleteSelectOption(csrfToken ?? "", listKey);
      setDirty(activeKey, false);
      openTab({ kind: "selectoptions", title: t("selectoptions.title"), ref: "" });
      notifyTreeChanged();
      forceClose(activeKey);
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
    }
  };

  const newList = () => {
    setDirty(activeKey, false);
    openTab({ kind: "selectoptions", title: t("selectoptions.new"), ref: "new" });
    forceClose(activeKey);
  };

  return (
    <div className="select-options-tab">
      <h2>{isNew ? t("selectoptions.new") : t("selectoptions.edit_title", { target: title || listKey })}</h2>
      <div className="modal-form">
        <h3>{t("selectoptions.general")}</h3>
        <label className="field">
          <span>{t("selectoptions.key")}</span>
          <StudioInput value={key} disabled={!isNew} onChange={(event) => { setKey(event.target.value); touch(); }} />
          <span className="hint">{t("selectoptions.key_hint")}</span>
        </label>
        <label className="field">
          <span>{t("common.name")}</span>
          <StudioInput value={title} onChange={(event) => { setTitle(event.target.value); touch(); }} />
        </label>
        <label className="field">
          <span>{t("selectoptions.group")}</span>
          <StudioInput value={groupName} onChange={(event) => { setGroupName(event.target.value); touch(); }} />
        </label>
        <div className="settings-check">
          <StudioCheckbox
            checked={adminOnly}
            onChange={(event) => { setAdminOnly(event.target.checked); touch(); }}
          />
          <span>{t("selectoptions.admin_only")}</span>
        </div>

        <h3>{t("selectoptions.entries")}</h3>
        <table className="grid-table select-options-table">
          <thead>
            <tr>
              <th>{t("selectoptions.entry_label")}</th>
              <th>{t("selectoptions.entry_value")}</th>
              <th>{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, index) => (
              <tr key={index}>
                <td>
                  {editing === index ? (
                    <input
                      autoFocus
                      aria-label={t("selectoptions.entry_label")}
                      value={entry.label}
                      onChange={(event) => patchEntry(index, { label: event.target.value })}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(event) => { if (event.key === "Enter") setEditing(null); }}
                    />
                  ) : (
                    <button type="button" className="select-option-cell" onClick={() => setEditing(index)}>
                      {entry.label || "–"}
                    </button>
                  )}
                </td>
                <td>
                  {editing === index ? (
                    <input
                      aria-label={t("selectoptions.entry_value")}
                      value={entry.value}
                      onChange={(event) => patchEntry(index, { value: event.target.value })}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(event) => { if (event.key === "Enter") setEditing(null); }}
                    />
                  ) : (
                    <button type="button" className="select-option-cell" onClick={() => setEditing(index)}>
                      {entry.value || "–"}
                    </button>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className="tree-row-action"
                    aria-label={t("common.edit")}
                    onClick={() => setEditing(index)}
                  >
                    <Icon name="edit" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="tree-row-action"
                    aria-label={t("common.delete")}
                    disabled={entries.length <= 1}
                    onClick={() => { setEntries((current) => current.filter((_, i) => i !== index)); touch(); }}
                  >
                    <Icon name="close" aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr><td colSpan={3} className="grid-empty">{t("objects.none_found")}</td></tr>
            )}
          </tbody>
        </table>
        <div className="select-options-entry-actions">
          <button
            type="button"
            onClick={() => { setEntries((current) => [...current, { value: "", label: "" }]); setEditing(entries.length); touch(); }}
          >
            <Icon name="add" aria-hidden /> {t("selectoptions.entry_add")}
          </button>
          <span className="hint">{t("selectoptions.entries_hint")}</span>
        </div>

        <h3>{t("selectoptions.usages")}</h3>
        <table className="grid-table select-options-usage">
          <thead>
            <tr>
              <th>{t("objects.class_column")}</th>
              <th>{t("schema.field")}</th>
            </tr>
          </thead>
          <tbody>
            {usage.map((row, index) => (
              <tr key={index}>
                <td>
                  <button
                    type="button"
                    className="select-option-cell"
                    onClick={() => openTab({ kind: "class", title: row.class_name || row.class_key, ref: row.class_id })}
                  >
                    {row.class_name || row.class_key}
                  </button>
                </td>
                <td>{row.field_name} <span className="muted">({row.field_type})</span></td>
              </tr>
            ))}
            {usage.length === 0 && (
              <tr><td colSpan={2} className="grid-empty">{t("selectoptions.usages_none")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <ActionFooter
        label={t("selectoptions.title")}
        info={<strong>{title || key || t("selectoptions.new")}</strong>}
      >
        <button type="button" aria-label={t("common.reload")} title={t("common.reload")} disabled={busy} onClick={loadCurrent}>
          <Icon name="refresh" aria-hidden />
        </button>
        <button type="button" disabled={busy} onClick={newList}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        {!isNew && (
          <button type="button" disabled={busy} onClick={() => void remove()}>
            {t("common.delete")}
          </button>
        )}
        <button type="button" className="primary" disabled={busy || (isNew && !/^[a-z_][a-z0-9_]*$/.test(key.trim().toLowerCase())) || !entries.some((entry) => entry.value.trim() !== "" && entry.label.trim() !== "")} onClick={() => void save()}>
          {t("common.save")}
        </button>
      </ActionFooter>
    </div>
  );
}
