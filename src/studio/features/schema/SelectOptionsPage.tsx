// Select options (Auswahllisten) page in the shared
// SettingsWorkspace layout: searchable grouped list on the
// left, opened lists as sub-tabs above the editor, shared
// bottom bar (reload / new / export / import / delete / save).
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch } from "../../../api/client";
import { deleteSelectOption, listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { SelectOptionsTab, type SelectOptionActions } from "./SelectOptionsTab";
import { useTabsStore } from "../../workspace/tabsStore";

export function SelectOptionsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [lists, setLists] = useState<SelectOptionList[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, SelectOptionActions>());
  const [, setActionsTick] = useState(0);

  const load = useCallback(async () => {
    try {
      setLists(await listSelectOptions());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerActions = (id: string | number) => (actions: SelectOptionActions | null) => {
    const key = String(id);
    const previous = actionsRef.current.get(key);
    if (actions) {
      actionsRef.current.set(key, actions);
    } else {
      actionsRef.current.delete(key);
    }
    if (previous?.busy !== actions?.busy || previous?.dirty !== actions?.dirty) {
      setActionsTick((current) => current + 1);
    }
  };

  const activeActions = activeId !== null ? actionsRef.current.get(String(activeId)) : undefined;
  const setMainDirty = useTabsStore((state) => state.setDirty);
  const mainTabKey = useTabsStore((state) => state.activeKey);
  const anyDirty = [...actionsRef.current.values()].some((actions) => actions.dirty);
  useEffect(() => {
    if (mainTabKey) setMainDirty(mainTabKey, anyDirty);
  }, [anyDirty, mainTabKey, setMainDirty]);

  const exportByKey = async (key: string, label: string) => {
    try {
      const response = await apiFetch(`/select-options/${encodeURIComponent(key)}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${label}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const deleteByKey = async (key: string, label: string) => {
    if (!(await uiConfirm(t("selectoptions.delete_confirm", { name: label }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await deleteSelectOption(csrfToken ?? "", key);
      useToastStore.getState().push(t("selectoptions.deleted", { name: label }), "success");
      close(key);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <SettingsWorkspace
      items={lists.map((row) => ({
        id: row.key,
        label: row.title || row.key,
        group: row.group_name ?? "",
        icon: <Icon name="list" aria-hidden />,
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        actionsRef.current.delete(String(id));
        close(id);
      }}
      onReorder={reorder}
      itemMenu={(item) => [
        {
          label: t("classes.export"), icon: "download",
          action: () => void exportByKey(String(item.id), item.label),
        },
        {
          label: t("common.delete"), icon: "delete", danger: true,
          action: () => void deleteByKey(String(item.id), item.label),
        },
      ]}
      onCreate={() => select("new")}
      createLabel={t("selectoptions.new")}
      onReload={() => void load()}
      footerActions={
        activeActions ? (
          <>
            <button
              type="button"
              className="document-footer-reload"
              aria-label={t("common.reload")}
              title={t("common.reload")}
              disabled={activeActions.busy}
              onClick={activeActions.reloadList}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={activeActions.busy}
              items={[
                { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportList },
                { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importList },
              ]}
            />
            <button type="button" className="context-danger" disabled={activeActions.busy || !activeActions.canDelete} onClick={activeActions.deleteList}>
              {t("common.delete")}
            </button>
            <button type="button" className="context-danger" disabled={activeActions.busy} onClick={activeActions.discard}>
              {t("common.discard")}
            </button>
            <button type="button" className="primary" disabled={activeActions.busy} onClick={activeActions.save}>
              {t("common.save")}
            </button>
          </>
        ) : null
      }
    >
      {(active, open) =>
        open.length === 0 ? (
          <p className="hint">{t("selectoptions.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <SelectOptionsTab
                listKey={String(id)}
                embedded
                onActions={registerActions(id)}
                onCreated={(key) => {
                  select(key);
                  close(String(id));
                  void load();
                }}
                onDeleted={() => {
                  close(String(id));
                  void load();
                }}
              />
            </div>
          ))
        )
      }
    </SettingsWorkspace>
  );
}
