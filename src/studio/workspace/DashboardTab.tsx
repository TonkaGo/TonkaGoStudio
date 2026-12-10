// Dashboard tab of the TonkaGo-Studio: overview and quick actions.
import { useT } from "../i18n";
import { useEffect, useState } from "react";

import * as api from "../../api/endpoints";
import type { Class, ObjectNode } from "../../api/types";
import { useOpenTab } from "./tabRoutes";

export function DashboardTab() {
  const t = useT();
  const [classes, setClasses] = useState<Class[]>([]);
  const [roots, setRoots] = useState<ObjectNode[]>([]);
  const openTab = useOpenTab();

  useEffect(() => {
    void api.listClasses().then(setClasses);
    void api.listRoots().then(setRoots);
  }, []);

  return (
    <div className="dashboard">
      <h2>TonkaGo-Studio</h2>
      <div className="dashboard-cards">
        <div className="dashboard-card">
          <h3>{t("dashboard.classes_title")}</h3>
          <p>{classes.length} {t("dashboard.classes_count")}</p>
          <button
            type="button"
            onClick={() => openTab({ kind: "class", title: t("classes.new"), ref: 0 })}
          >
            {t("dashboard.create_class")}
          </button>
        </div>
        <div className="dashboard-card">
          <h3>{t("dashboard.object_tree")}</h3>
          <p>{roots.length} {t("dashboard.root_nodes")}</p>
          <button
            type="button"
            onClick={() => openTab({ kind: "object", title: t("objects.new"), ref: 0 })}
          >
            {t("tree.create_object")}
          </button>
        </div>
      </div>
      <p className="dashboard-hint">
        {t("dashboard.hint")}
      </p>
    </div>
  );
}
