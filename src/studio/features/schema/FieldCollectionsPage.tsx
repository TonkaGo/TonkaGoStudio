// Field collections page in the shared SettingsWorkspace layout
// (like the classes page): searchable list on the left, opened
// collections as sub-tabs above the editor, shared bottom bar
// (reload / new / export / import / save) below.
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch } from "../../../api/client";
import { deleteFieldCollection, listFieldCollections } from "../../../api/fieldcollections";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { FieldCollectionsTab, type FieldCollectionActions } from "./FieldCollectionsTab";
import { useTabsStore } from "../../workspace/tabsStore";
import { useSchemaBulkStore } from "./schemaBulkStore";

type CollectionRow = Awaited<ReturnType<typeof listFieldCollections>>[number];

export function FieldCollectionsPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, FieldCollectionActions>());
  const [, setActionsTick] = useState(0);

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
    const previous = actionsRef.current.get(key);
    if (actions) {
      actionsRef.current.set(key, {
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
      } as FieldCollectionActions);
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
      const response = await apiFetch(`/fieldcollections/${encodeURIComponent(key)}/export`, {}, csrfToken ?? "");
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
    if (!(await uiConfirm(t("collections.delete_confirm", { collectionKey: key }), { title: t("collections.delete_title"), confirmLabel: t("common.delete"), danger: true }))) {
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
        actionsRef.current.delete(String(id));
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
                onClick={activeActions.reloadCollection}
              >
                <Icon name="refresh" aria-hidden />
              </button>
              <FooterMoreMenu
                label={t("classes.more")}
                disabled={activeActions.busy}
                items={[
                { label: t("collections.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportCollection },
                { label: t("collections.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importCollection },
                { label: t("schema.bulk_export"), icon: "download", onClick: () => useSchemaBulkStore.getState().open("export") },
                { label: t("schema.bulk_import"), icon: "upload", onClick: () => useSchemaBulkStore.getState().open("import") },
                ]}
              />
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
          <p className="hint">{t("collections.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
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
        )
      }
    </SettingsWorkspace>
  );
}
