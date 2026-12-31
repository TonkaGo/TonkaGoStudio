// Field collections page in the shared SettingsWorkspace layout
// (like the classes page): searchable list on the left, opened
// collections as sub-tabs above the editor, shared action footer
// (reload / more: export, import / discard / save) below.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { deleteFieldCollection, listFieldCollections } from "../../../api/fieldcollections";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirmDelete } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { FieldCollectionsTab, type FieldCollectionActions } from "./FieldCollectionsTab";
import { useSchemaBulkStore } from "./schemaBulkStore";
import { downloadFrom } from "../../shared/download";

type CollectionRow = Awaited<ReturnType<typeof listFieldCollections>>[number];

interface Props {
  /** List opened with the page: a key, "new" or empty for the overview. */
  initialKey: string;
}

export function FieldCollectionsPage({ initialKey }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(initialKey || null);
  const editors = useEditorRegistry<FieldCollectionActions>(activeId);

  const load = useCallback(async () => {
    try {
      setCollections(await listFieldCollections());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const registerActions = (id: string | number) => (actions: FieldCollectionActions | null) => {
    const key = String(id);
    editors.register(id)(actions ? {
      ...actions,
      created: (newKey: string) => {
        select(newKey);
        close(key);
        void load();
      },
      deleted: () => {
        close(key);
        void load();
      },
    } as FieldCollectionActions : null);
  };

  const activeActions = editors.active;

  const exportByKey = async (key: string, label: string) => {
    try {
      await downloadFrom(`/fieldcollections/${encodeURIComponent(key)}/export`, `${label}.json`, csrfToken ?? "");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const deleteByKey = async (key: string, label: string) => {
    if (!(await uiConfirmDelete(t("collections.delete_confirm", { collectionKey: key }), t("collections.delete_title")))) {
      return;
    }
    try {
      await deleteFieldCollection(csrfToken ?? "", key);
      useToastStore.getState().push(t("collections.deleted", { name: label }), "success");
      close(key);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <SettingsWorkspace
      items={collections.map((row) => ({
        id: row.key,
        label: row.title || row.key,
        group: row.group_name ?? "",
        icon: <Icon name={row.icon || "view_list"} aria-hidden />,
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
          label: t("collections.export"), icon: "download",
          action: () => void exportByKey(String(item.id), item.label),
        },
        {
          label: t("common.delete"), icon: "delete", danger: true,
          action: () => void deleteByKey(String(item.id), item.label),
        },
      ]}
      onCreate={() => select("new")}
      createLabel={t("collections.new")}
      onReload={() => {
        void load();
        activeActions?.reloadCollection();
      }}
      reloadDisabled={activeActions?.busy}
      headActions={
        <FooterMoreMenu
          label={t("classes.more")}
          items={[
            { label: t("schema.bulk_export"), icon: "download", onClick: () => useSchemaBulkStore.getState().open("export") },
            { label: t("schema.bulk_import"), icon: "upload", onClick: () => useSchemaBulkStore.getState().open("import") },
          ]}
        />
      }
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("collections.select_hint")}
      footerMenu={
        activeActions ? (
          <FooterMoreMenu
            label={t("classes.more")}
            disabled={activeActions.busy}
            items={[
              { label: t("collections.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportCollection },
              { label: t("collections.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importCollection },
            ]}
          />
        ) : null
      }
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor settings-editor-flush" hidden={String(id) !== String(active)}>
            <FieldCollectionsTab
              collectionKey={String(id)}
              embedded
              onActions={registerActions(id)}
              onCreated={(newKey) => {
                select(newKey);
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
