// Select options tab (editor-style master/detail): "Allgemein"
// (key, title, group, administrators only), the options table
// (display name / value / actions, inline editable like the
// elements PropertiesTable) and the usages table (class fields
// referencing this list via options_provider). Built from the
// studio's existing pieces: modal-form fields, grid-table,
// ActionFooter, settings-check.
import { useT } from "../../i18n";
import { useEffect, useRef, useState } from "react";

import { listClasses } from "../../../api/endpoints";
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
import { StudioInput, StudioSwitch } from "../../ui/StudioFormElements";
import { StudioSelect } from "../../ui/StudioSelect";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { ActionFooter } from "../../ui/ActionFooter";
import { Icon } from "../../ui/Icon";
import { apiFetch, apiJson } from "../../../api/client";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import type { Class } from "../../../api/types";

interface Props {
  listKey: string; // empty string creates a new list
  embedded?: boolean;
  onActions?: (actions: SelectOptionActions | null) => void;
  onCreated?: (key: string) => void;
  onDeleted?: () => void;
}

export interface SelectOptionActions {
  save: () => void;
  discard: () => void;
  exportList: () => void;
  importList: () => void;
  reloadList: () => void;
  deleteList: () => void;
  busy: boolean;
  canDelete: boolean;
  dirty: boolean;
}

export function SelectOptionsTab({ listKey, embedded, onActions, onCreated, onDeleted }: Props) {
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
  const [dirtyLocal, setDirtyLocal] = useState(false);
  const [sourceClassKey, setSourceClassKey] = useState("");
  const [sourceField, setSourceField] = useState("");
  const [sourceFilterField, setSourceFilterField] = useState("");
  const [sourceFilterContains, setSourceFilterContains] = useState("");
  const [allClasses, setAllClasses] = useState<Class[]>([]);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const touch = () => { setDirty(activeKey, true); setDirtyLocal(true); };

  useEffect(() => {
    void listClasses().then(setAllClasses).catch(() => setAllClasses([]));
  }, []);

  const loadCurrent = () => {
    if (isNew) {
      setKey("");
      setTitle("");
      setGroupName("");
      setAdminOnly(false);
      setSourceClassKey("");
      setSourceField("");
      setSourceFilterField("");
      setSourceFilterContains("");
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
          setSourceClassKey(found.source_class_key ?? "");
          setSourceField(found.source_field ?? "");
          setSourceFilterField(found.source_filter?.field ?? "");
          setSourceFilterContains(found.source_filter?.contains ?? "");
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
  }, [listKey, isNew, reloadNonce]);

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
          key: key.trim(), title, group_name: groupName, admin_only: adminOnly, options: cleaned, source_class_key: sourceClassKey, source_field: sourceField, source_filter: { field: sourceFilterField, contains: sourceFilterContains },
        });
        useToastStore.getState().push(t("selectoptions.created", { name: created.title || created.key }), "success");
        setDirty(activeKey, false); setDirtyLocal(false);
        notifyTreeChanged();
        if (embedded) {
          onCreated?.(created.key);
        } else {
          openTab({ kind: "selectoptions", title: created.title || created.key, ref: created.key });
          forceClose(activeKey);
        }
      } else {
        await updateSelectOption(csrfToken ?? "", listKey, {
          title, group_name: groupName, admin_only: adminOnly, options: cleaned,
          source_class_key: sourceClassKey, source_field: sourceField,
          source_filter: { field: sourceFilterField, contains: sourceFilterContains },
        });
        useToastStore.getState().push(t("selectoptions.saved"), "success");
        setDirty(activeKey, false); setDirtyLocal(false);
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
      setDirty(activeKey, false); setDirtyLocal(false);
      notifyTreeChanged();
      if (embedded) {
        onDeleted?.();
      } else {
        openTab({ kind: "selectoptions", title: t("selectoptions.title"), ref: "" });
        forceClose(activeKey);
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
    }
  };

  const newList = () => {
    setDirty(activeKey, false); setDirtyLocal(false);
    openTab({ kind: "selectoptions", title: t("selectoptions.new"), ref: "new" });
    forceClose(activeKey);
  };

  const reloadList = () => setReloadNonce((current) => current + 1);

  const exportList = async () => {
    try {
      const response = await apiFetch(`/select-options/${encodeURIComponent(listKey)}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${key || listKey || "selectoption"}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const importListFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { kind?: string; key?: string; title?: string; group_name?: string; admin_only?: boolean; options?: unknown };
      if (!Array.isArray(parsed.options)) {
        throw new Error(t("selectoptions.import_invalid"));
      }
      const result = await apiJson<{ key: string; title: string }>("/select-options/import", {
        method: "POST",
        body: JSON.stringify({
          kind: parsed.kind, key: parsed.key, title: parsed.title,
          group_name: parsed.group_name, admin_only: parsed.admin_only ?? false,
          options: parsed.options,
        }),
      }, csrfToken ?? "");
      useToastStore.getState().push(t("selectoptions.import_done", { name: result.title || result.key }), "success");
      notifyTreeChanged();
      if (embedded) {
        onCreated?.(result.key);
      } else {
        openTab({ kind: "selectoptions", title: result.title || result.key, ref: result.key });
      }
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const discardList = () => {
    if (embedded) {
      setReloadNonce((current) => current + 1);
      return;
    }
    newList();
  };

  useEffect(() => {
    if (!embedded) return;
    onActions?.({
      save: () => void save(),
      discard: discardList,
      exportList: () => void exportList(),
      importList: () => importInputRef.current?.click(),
      reloadList,
      deleteList: () => void remove(),
      busy,
      canDelete: !isNew,
      dirty: dirtyLocal,
    });
  });

  const sourceClass = allClasses.find((row) => (row.key || row.name) === sourceClassKey);
  const filledEntries = entries.filter((entry) => entry.value.trim() !== "" || entry.label.trim() !== "").length;
  const valueCounts = entries.reduce<Record<string, number>>((counts, entry) => {
    const value = entry.value.trim();
    if (value) counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
  const addEntry = () => {
    setEntries((current) => [...current, { value: "", label: "" }]);
    setEditing(entries.length);
    touch();
  };
  const moveEntry = (index: number, delta: number) => {
    setEntries((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    touch();
  };

  return (
    <div className="select-options-tab">
      <div className="studio-cards select-options-cards">
        <section className="studio-card">
          <header>
            <Icon name="tune" aria-hidden />
            <h4>{t("selectoptions.general")}</h4>
          </header>
          <div className="studio-card-fields">
            <label className="studio-field">
              <span className="studio-field-label">{t("selectoptions.key")}</span>
              <StudioInput value={key} disabled={!isNew} onChange={(event) => { setKey(event.target.value); touch(); }} />
              <span className="studio-field-hint">{t("selectoptions.key_hint")}</span>
            </label>
            <label className="studio-field">
              <span className="studio-field-label">{t("common.name")}</span>
              <StudioInput value={title} onChange={(event) => { setTitle(event.target.value); touch(); }} />
            </label>
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("selectoptions.group")}</span>
              <StudioInput value={groupName} onChange={(event) => { setGroupName(event.target.value); touch(); }} />
            </label>
          </div>
          <div className="studio-setting">
            <div><strong>{t("selectoptions.admin_only")}</strong></div>
            <StudioSwitch checked={adminOnly} ariaLabel={t("selectoptions.admin_only")} onChange={(checked) => { setAdminOnly(checked); touch(); }} />
          </div>
        </section>

        <section className="studio-card">
          <header>
            <Icon name="database" aria-hidden />
            <h4>{t("selectoptions.source")}</h4>
          </header>
          <label className="studio-field">
            <span className="studio-field-label">{t("selectoptions.source")}</span>
            <StudioSelect
              value={sourceClassKey}
              options={[
                { value: "", label: t("selectoptions.source_fixed") },
                ...allClasses.map((row) => ({ value: row.key || row.name, label: row.name })),
              ]}
              onChange={(value) => { setSourceClassKey(value); setSourceField(""); touch(); }}
            />
          </label>
          {sourceClassKey ? (
            <>
              <div className="studio-card-fields">
                <label className="studio-field is-wide">
                  <span className="studio-field-label">{t("selectoptions.source_field")}</span>
                  <StudioSelect
                    value={sourceField}
                    options={[
                      { value: "", label: t("selectoptions.source_field_default") },
                      ...((sourceClass?.definition.fields ?? []).map((field) => ({ value: field.name, label: field.name }))),
                    ]}
                    onChange={(value) => { setSourceField(value); touch(); }}
                  />
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">{t("selectoptions.source_filter_field")}</span>
                  <StudioInput value={sourceFilterField} onChange={(event) => { setSourceFilterField(event.target.value); touch(); }} />
                </label>
                <label className="studio-field">
                  <span className="studio-field-label">{t("selectoptions.source_filter_contains")}</span>
                  <StudioInput value={sourceFilterContains} onChange={(event) => { setSourceFilterContains(event.target.value); touch(); }} />
                </label>
              </div>
              <p className="hint">{t("selectoptions.source_hint")}</p>
            </>
          ) : (
            <p className="hint">{t("selectoptions.entries_hint")}</p>
          )}
        </section>

        {!sourceClassKey && (
          <section className="studio-card is-wide">
            <header>
              <Icon name="list" aria-hidden />
              <h4>{t("selectoptions.entries")}</h4>
              <span className="studio-pill">{filledEntries}</span>
              <button type="button" className="studio-card-head-action" onClick={addEntry}>
                <Icon name="add" aria-hidden /> {t("selectoptions.entry_add")}
              </button>
            </header>
            <table className="studio-card-table select-options-table">
              <thead>
                <tr>
                  <th className="select-options-index">#</th>
                  <th>{t("selectoptions.entry_label")}</th>
                  <th>{t("selectoptions.entry_value")}</th>
                  <th className="select-options-actions-col" aria-label={t("common.actions")} />
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => {
                  const duplicate = entry.value.trim() !== "" && valueCounts[entry.value.trim()] > 1;
                  return (
                    <tr key={index}>
                      <td className="select-options-index">{index + 1}</td>
                      <td>
                        <StudioInput
                          autoFocus={editing === index}
                          aria-label={t("selectoptions.entry_label")}
                          placeholder={t("selectoptions.entry_label")}
                          value={entry.label}
                          onFocus={() => setEditing(index)}
                          onChange={(event) => patchEntry(index, { label: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && index === entries.length - 1) {
                              event.preventDefault();
                              addEntry();
                            }
                          }}
                        />
                      </td>
                      <td>
                        <StudioInput
                          aria-label={t("selectoptions.entry_value")}
                          placeholder={t("selectoptions.entry_value")}
                          className={duplicate ? "is-invalid" : undefined}
                          title={duplicate ? t("selectoptions.duplicate_value") : undefined}
                          value={entry.value}
                          onFocus={() => setEditing(index)}
                          onChange={(event) => patchEntry(index, { value: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && index === entries.length - 1) {
                              event.preventDefault();
                              addEntry();
                            }
                          }}
                        />
                      </td>
                      <td className="select-options-actions-col">
                        <span className="select-options-row-actions">
                          <button type="button" className="icon-button" aria-label={t("common.move_up")} title={t("common.move_up")} disabled={index === 0} onClick={() => moveEntry(index, -1)}>
                            <Icon name="arrow_upward" aria-hidden />
                          </button>
                          <button type="button" className="icon-button" aria-label={t("common.move_down")} title={t("common.move_down")} disabled={index === entries.length - 1} onClick={() => moveEntry(index, 1)}>
                            <Icon name="arrow_downward" aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="icon-button danger"
                            aria-label={t("common.delete")}
                            title={t("common.delete")}
                            disabled={entries.length <= 1}
                            onClick={() => { setEntries((current) => current.filter((_, i) => i !== index)); touch(); }}
                          >
                            <Icon name="delete" aria-hidden />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button type="button" className="select-options-add-row" onClick={addEntry}>
              <Icon name="add" aria-hidden /> {t("selectoptions.entry_add")}
            </button>
          </section>
        )}

        <section className="studio-card is-wide">
          <header>
            <Icon name="link" aria-hidden />
            <h4>{t("selectoptions.usages")}</h4>
            <span className="studio-pill">{usage.length}</span>
          </header>
          {usage.length === 0 ? (
            <p className="hint">{t("selectoptions.usages_none")}</p>
          ) : (
            <ul className="select-options-usages">
              {usage.map((row, index) => (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => openTab({ kind: "class", title: row.class_name || row.class_key, ref: row.class_id })}
                  >
                    <Icon name="schema" aria-hidden />
                    <strong>{row.class_name || row.class_key}</strong>
                    <span>{row.field_name}</span>
                    <span className="studio-pill">{row.field_type}</span>
                    <Icon name="open_in_new" className="select-options-usage-open" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {embedded && (
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importListFile(file);
          }}
        />
      )}
      {!embedded && (
      <ActionFooter
        label={t("selectoptions.title")}
        info={
          <>
            <button type="button" className="document-footer-reload" aria-label={t("common.reload")} title={t("common.reload")} disabled={busy} onClick={loadCurrent}>
              <Icon name="refresh" aria-hidden />
            </button>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={busy}
              items={[
                { label: t("classes.export"), icon: "download", disabled: isNew, onClick: () => void exportList() },
                { label: t("classes.import"), icon: "upload", disabled: busy, onClick: () => importInputRef.current?.click() },
              ]}
            />
            <strong>{title || key || t("selectoptions.new")}</strong>
          </>
        }
      >
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importListFile(file);
          }}
        />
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
      )}
    </div>
  );
}
