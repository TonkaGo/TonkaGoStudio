import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { DocumentTab } from "../src/studio/features/documents/DocumentTab";
import { useTabsStore } from "../src/studio/workspace/tabsStore";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "recyclebin.element": "Element",
    "schema.tab": "Tab",
  },
}));

useTabsStore.getState().openTab({ kind: "document", ref: 20, title: "Test" });
const root = document.getElementById("root");
if (!root) throw new Error("Missing browser test root");
createRoot(root).render(<MemoryRouter><DocumentTab documentId={20} /></MemoryRouter>);
