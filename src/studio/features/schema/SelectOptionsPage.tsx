// Select options (Auswahllisten) page in the shared
// SettingsWorkspace layout: searchable grouped list on the
// left, opened lists as sub-tabs above the editor, shared
// action footer (reload / more: export, import / delete / discard / save).
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch } from "../../../api/client";
import { deleteSelectOption, listSelectOptions, type SelectOptionList } from "../../../api/selectoptions";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { SelectOptionsTab, type SelectOptionActions } from "./SelectOptionsTab";

export function SelectOptionsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [lists, setLists] = useState<SelectOptionList[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const editors = useEditorRegistry<SelectOptionActions>(activeId);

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

  const activeActions = editors.active;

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
        editors.forget(id);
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
      onReload={() => {
        void load();
        activeActions?.reloadList();
      }}
      reloadDisabled={activeActions?.busy}
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("selectoptions.select_hint")}
      footerMenu={
        activeActions ? (
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={activeActions.busy}
            items={[
              { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportList },
              { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importList },
            ]}
          />
        ) : null
      }
      footerActions={
        activeActions ? (
            <button
              type="button"
              className="icon-button danger"
              aria-label={t("common.delete")}
              title={t("common.delete")}
              disabled={activeActions.busy || !activeActions.canDelete}
              onClick={activeActions.deleteList}
            >
              <Icon name="delete" aria-hidden />
            </button>
        ) : null
      }
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor settings-editor-flush" hidden={String(id) !== String(active)}>
            <SelectOptionsTab
              listKey={String(id)}
              embedded
              onActions={editors.register(id)}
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
      }
    </SettingsWorkspace>
  );
}
