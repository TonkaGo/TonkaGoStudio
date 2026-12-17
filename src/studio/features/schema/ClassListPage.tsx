// Classes page in the shared SettingsWorkspace layout: grouped
// class list (searchable) on the left, opened classes as
// sub-tabs above the editor — no per-class main workspace tabs.
// Editors stay mounted (hidden) while their sub-tab exists, so
// switching sub-tabs preserves unsaved editor state.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { deleteClass, listClasses } from "../../../api/endpoints";
import { apiFetch } from "../../../api/client";
import { useAuthStore } from "../../auth/authStore";
import { uiConfirm } from "../../ui/dialogs";
import type { Class } from "../../../api/types";
import { messageOf } from "../../shared/messages";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { ClassTab, type ClassTabActions } from "./ClassTab";
import { useSchemaBulkStore } from "./schemaBulkStore";

// initialId opens one class right away (0 = new class): the legacy
// "class" tabs (dashboard, links from select options) land here.
export function ClassListPage({ initialId }: { initialId?: number } = {}) {
  const t = useT();
  const [classes, setClasses] = useState<Class[]>([]);
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(
    initialId === undefined || Number.isNaN(initialId) ? null : initialId === 0 ? "new" : initialId,
  );
  const editors = useEditorRegistry<ClassTabActions>(activeId);
  const openBulk = (mode: "export" | "import") => useSchemaBulkStore.getState().open(mode);


  const exportClassById = async (id: number, label: string) => {
    try {
      const response = await apiFetch(`/classes/${id}/export`, {}, csrfToken ?? "");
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

  const deleteClassById = async (id: number, label: string) => {
    if (!(await uiConfirm(t("classes.delete_confirm", { name: label }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await deleteClass(csrfToken ?? "", id);
      useToastStore.getState().push(t("classes.deleted", { name: label }), "success");
      close(id);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const registerActions = (id: string | number) => (actions: ClassTabActions | null) => {
    const key = String(id);
    editors.register(id)(actions ? {
      ...actions,
      created: (newId) => {
        select(newId);
        close(key);
        void load();
      },
    } : null);
  };

  const activeActions = editors.active;

  const load = useCallback(async () => {
    try {
      setClasses(await listClasses());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SettingsWorkspace
      items={classes.map((row) => ({
        id: row.id,
        label: row.name,
        group: row.group_name ?? "",
        icon: <Icon name={row.icon || "category"} aria-hidden />,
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
          action: () => void exportClassById(Number(item.id), item.label),
        },
        {
          label: t("common.delete"), icon: "delete", danger: true,
          action: () => void deleteClassById(Number(item.id), item.label),
        },
      ]}
      onCreate={() => select("new")}
      createLabel={t("classes.new")}
      onReload={() => {
        void load();
        activeActions?.reloadClass();
      }}
      reloadDisabled={activeActions?.busy}
      headActions={
        <FooterMoreMenu
          label={t("classes.more")}
          items={[
            { label: t("schema.bulk_export"), icon: "download", onClick: () => openBulk("export") },
            { label: t("schema.bulk_import"), icon: "upload", onClick: () => openBulk("import") },
          ]}
        />
      }
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("classes.select_hint")}
      footerActions={
        activeActions ? (
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={activeActions.busy}
            items={[
              { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportClass },
              { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importClass },
            ]}
          />
        ) : null
      }
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor settings-editor-flush" hidden={String(id) !== String(active)}>
            <ClassTab
              classId={String(id) === "new" ? 0 : Number(id)}
              embedded
              onActions={registerActions(id)}
              onCreated={(newId) => {
                select(newId);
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
