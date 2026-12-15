// Classes page in the shared SettingsWorkspace layout: grouped
// class list (searchable) on the left, opened classes as
// sub-tabs above the editor — no per-class main workspace tabs.
// Editors stay mounted (hidden) while their sub-tab exists, so
// switching sub-tabs preserves unsaved editor state.
import { useCallback, useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { listClasses } from "../../../api/endpoints";
import type { Class } from "../../../api/types";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { Icon } from "../../ui/Icon";
import { ClassTab, type ClassTabActions } from "./ClassTab";

export function ClassListPage() {
  const t = useT();
  const [classes, setClasses] = useState<Class[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, ClassTabActions>());
  const [, setActionsTick] = useState(0);

  const registerActions = (id: string | number) => (actions: ClassTabActions | null) => {
    const key = String(id);
    const previous = actionsRef.current.get(key);
    if (actions) {
      actionsRef.current.set(key, actions);
    } else {
      actionsRef.current.delete(key);
    }
    if (previous?.busy !== actions?.busy) {
      setActionsTick((current) => current + 1);
    }
  };

  const activeActions = activeId !== null ? actionsRef.current.get(String(activeId)) : undefined;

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
        icon: row.icon || "category",
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        actionsRef.current.delete(String(id));
        close(id);
      }}
      onReorder={reorder}
      onCreate={() => select("new")}
      createLabel={t("classes.new")}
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
              onClick={activeActions.reloadClass}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={activeActions.busy}
              items={[
                { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportClass },
                { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importClass },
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
          <p className="hint">{t("classes.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <ClassTab classId={String(id) === "new" ? 0 : Number(id)} embedded onActions={registerActions(id)} />
            </div>
          ))
        )
      }
    </SettingsWorkspace>
  );
}
