// Select options tab: edit one named value/label list (ReferenceCMS
// Select Options). The admin sidebar lists the lists; this tab
// edits key/title and the entries. Referenced by class fields via
// options_provider.
import { useT } from "../../i18n";
import { useEffect, useState } from "react";

import {
  createSelectOption,
  deleteSelectOption,
  listSelectOptions,
  updateSelectOption,
  type SelectOptionEntry,
} from "../../../api/selectoptions";
import { useAuthStore } from "../../auth/authStore";
import { useOpenTab } from "../../workspace/tabRoutes";
import { useTabsStore } from "../../workspace/tabsStore";
import { messageOf } from "../../shared/messages";
import { notifyTreeChanged } from "../../tree/SidebarSection";
import { uiConfirm } from "../../ui/dialogs";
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

  const isNew = listKey === "";
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [entries, setEntries] = useState<SelectOptionEntry[]>([{ value: "", label: "" }]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) {
      return;
    }
    void listSelectOptions()
      .then((lists) => {
        const found = lists.find((candidate) => candidate.key === listKey);
        if (found) {
          setKey(found.key);
          setTitle(found.title);
          setEntries(found.options.length > 0 ? found.options : [{ value: "", label: "" }]);
        }
      })
      .catch((err) => setError(messageOf(err)));
  }, [listKey, isNew]);

  const patchEntry = (index: number, patch: Partial<SelectOptionEntry>) => {
    setEntries((current) => current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
    setDirty(activeKey, true);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cleaned = entries
        .map((entry) => ({ value: entry.value.trim(), label: entry.label.trim() }))
        .filter((entry) => entry.value !== "" || entry.label !== "");
      if (isNew) {
        const created = await createSelectOption(csrfToken ?? "", { key: key.trim(), title, options: cleaned });
        setNotice(t("selectoptions.created", { name: created.title || created.key }));
        setDirty(activeKey, false);
        openTab({ kind: "selectoptions", title: created.title || created.key, ref: created.key });
        notifyTreeChanged();
        forceClose(activeKey);
      } else {
        await updateSelectOption(csrfToken ?? "", listKey, { title, options: cleaned });
        setNotice(t("selectoptions.saved"));
        setDirty(activeKey, false);
        notifyTreeChanged();
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await uiConfirm(t("selectoptions.delete_confirm", { name: title || listKey })))) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteSelectOption(csrfToken ?? "", listKey);
      setDirty(activeKey, false);
      openTab({ kind: "selectoptions", title: t("selectoptions.title"), ref: "" });
      notifyTreeChanged();
      forceClose(activeKey);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <div className="select-options-tab">
      <h2>{isNew ? t("selectoptions.new") : t("selectoptions.edit_title", { target: title || listKey })}</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p className="ok">{notice}</p>}
      <div className="modal-form">
        <label className="field">
          <span>{t("selectoptions.key")}</span>
          <input value={key} disabled={!isNew} onChange={(event) => { setKey(event.target.value); setDirty(activeKey, true); }} />
        </label>
        <label className="field">
          <span>{t("common.name")}</span>
          <input value={title} onChange={(event) => { setTitle(event.target.value); setDirty(activeKey, true); }} />
        </label>
        <div className="field">
          <span>{t("selectoptions.entries")}</span>
          {entries.map((entry, index) => (
            <div key={index} className="select-option-row">
              <input
                aria-label={t("selectoptions.entry_value")}
                placeholder={t("selectoptions.entry_value")}
                value={entry.value}
                onChange={(event) => patchEntry(index, { value: event.target.value })}
              />
              <input
                aria-label={t("selectoptions.entry_label")}
                placeholder={t("selectoptions.entry_label")}
                value={entry.label}
                onChange={(event) => patchEntry(index, { label: event.target.value })}
              />
              <button
                type="button"
                className="tree-row-action"
                aria-label={t("common.delete")}
                disabled={entries.length <= 1}
                onClick={() => { setEntries((current) => current.filter((_, i) => i !== index)); setDirty(activeKey, true); }}
              >
                <Icon name="close" aria-hidden />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => { setEntries((current) => [...current, { value: "", label: "" }]); setDirty(activeKey, true); }}
          >
            <Icon name="add" aria-hidden /> {t("selectoptions.entry_add")}
          </button>
          <span className="hint">{t("selectoptions.entries_hint")}</span>
        </div>
      </div>
      <ActionFooter label={t("selectoptions.title")} info={<strong>{title || key || t("selectoptions.new")}</strong>}>
        <button type="button" disabled={busy} onClick={() => void save()}>
          {t("common.save")}
        </button>
        {!isNew && (
          <button type="button" disabled={busy} onClick={() => void remove()}>
            {t("common.delete")}
          </button>
        )}
      </ActionFooter>
    </div>
  );
}
