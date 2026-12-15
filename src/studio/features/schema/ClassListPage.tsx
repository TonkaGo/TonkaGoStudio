// Classes page in the shared SettingsWorkspace layout: grouped
// class list (searchable) on the left, opened classes as
// sub-tabs above the editor — no per-class main workspace tabs.
// Editors stay mounted (hidden) while their sub-tab exists, so
// switching sub-tabs preserves unsaved editor state.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { listClasses } from "../../../api/endpoints";
import type { Class } from "../../../api/types";
import { messageOf } from "../../shared/messages";
import { pushErrorToast } from "../../ui/toastStore";
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { ClassTab } from "./ClassTab";

export function ClassListPage() {
  const t = useT();
  const [classes, setClasses] = useState<Class[]>([]);
  const { openIds, activeId, select, close } = useSettingsTabs(null);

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
        icon: "category",
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={close}
      onCreate={() => select("new")}
      createLabel={t("classes.new")}
      onReload={() => void load()}
    >
      {(active, open) =>
        open.length === 0 ? (
          <p className="hint">{t("classes.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <ClassTab classId={String(id) === "new" ? 0 : Number(id)} />
            </div>
          ))
        )
      }
    </SettingsWorkspace>
  );
}
