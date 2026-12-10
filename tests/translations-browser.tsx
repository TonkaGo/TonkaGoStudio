import { createRoot } from "react-dom/client";
import { TranslationsTab } from "../src/studio/features/translations/TranslationsTab";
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

const root = document.getElementById("root");
if (!root) throw new Error("Missing browser test root");
createRoot(root).render(<TranslationsTab />);
