// Isolated browser harness for the object inheritance UI: object tree
// with the inherited-child arrow icon and the object editor with muted
// inherited values plus the restore button. All API calls are served
// from a synthetic in-page endpoint table, no backend or login needed.
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import "../src/styles/main.scss";
import { ObjectTree } from "../src/studio/tree/ObjectTree";
import { ObjectTab } from "../src/studio/features/objects/ObjectTab";
import { useTabsStore } from "../src/studio/workspace/tabsStore";

const classRow = {
  id: 10, key: "product", name: "Product", group_name: "",
  definition: {
    name: "Product", allow_inheritance: true,
    fields: [
      { name: "title", type: "input", localized: true, title: "Titel" },
      { name: "size", type: "input", title: "Größe" },
    ],
  },
  created_at: "2026-12-10T10:00:00Z", updated_at: "2026-12-10T10:00:00Z",
};

const rootNode = {
  id: 1, parent_id: null, key: "parent", path: "/parent", type: "object" as const,
  class_id: 10, class_name: "Product", inherit_parent: false,
  published: true, locked: false, updated_at: "2026-12-10T10:00:00Z",
};

const childNode = {
  id: 2, parent_id: 1, key: "child", path: "/parent/child", type: "object" as const,
  class_id: 10, class_name: "Product", inherit_parent: true,
  published: false, locked: false, updated_at: "2026-12-10T10:00:00Z",
};

const detail = {
  object: { ...childNode, data: { size: "L" } },
  class_name: "Product",
  class_definition: classRow.definition,
  inheritance: {
    overrides: { size: "L" },
    effective_data: { title: { de: "Mantel", en: "Coat" }, size: "L" },
    parent_data: { title: { de: "Mantel", en: "Coat" } },
    origins: { title: { languages: { de: 1, en: 1 } }, size: { object_id: 2 } },
    base_version: 1,
  },
  versions: [],
};

const languages = [
  { code: "de", name: "Deutsch", is_default: true, active: true, fallbacks: [], is_mandatory: false },
  { code: "en", name: "English", is_default: false, active: true, fallbacks: [], is_mandatory: false },
];

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  const json = (body: unknown): Response =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  if (path === "/admin/api/v1/objects/2") return json(detail);
  if (path.startsWith("/admin/api/v1/objects?parent_id=1")) return json([childNode]);
  if (path === "/admin/api/v1/objects") return json([rootNode]);
  if (path === "/admin/api/v1/classes") return json([classRow]);
  if (path === "/admin/api/v1/languages") return json(languages);
  if (path.startsWith("/admin/api/v1/fieldcollections")) return json([]);
  if (path.startsWith("/admin/api/v1/translations")) return json([]);
  if (path.startsWith("/admin/api/v1/elements/object/2/editlock")) return json({ locked: false, mine: false });
  return json({});
};
void realFetch;

useTabsStore.getState().openTab({ kind: "object", ref: 2, title: "/parent/child" });

const root = document.getElementById("root");
if (!root) throw new Error("Missing browser test root");
createRoot(root).render(
  <MemoryRouter>
    <div style={{ display: "flex", minHeight: "100vh" }}>
      <div style={{ width: "340px", borderRight: "1px solid #ccc" }}>
        <ObjectTree />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <ObjectTab objectId={2} />
      </div>
    </div>
  </MemoryRouter>,
);
