import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Modal } from "../src/studio/ui/Modal";
import { useI18nStore } from "../src/studio/i18n";

// German source texts for the converted studio keys (exact original wording).
useI18nStore.setState((state) => ({
  language: "de",
  messages: {
    ...state.messages,
    "common.close": "Schließen",
    "common.save": "Speichern",
  },
}));

test("modal associates its title and keeps actions in the footer", () => {
  const html = renderToStaticMarkup(
    <Modal title="Einstellungen" onClose={() => {}} footer={<button>Speichern</button>}>
      <label>Inhalt<input /></label>
    </Modal>,
  );
  const titleId = html.match(/aria-labelledby="([^"]+)"/)?.[1];
  expect(titleId).toBeDefined();
  expect(html).toContain(`<h2 id="${titleId}">Einstellungen</h2>`);
  expect(html).toContain('aria-modal="true"');
  expect(html).toMatch(/<footer[^>]*><button>Speichern<\/button><\/footer>/);
});

test("a non-dismissible modal disables its close button", () => {
  const html = renderToStaticMarkup(<Modal title="Upload" closeDisabled onClose={() => {}}>Lädt</Modal>);
  expect(html).toMatch(/aria-label="Schließen" disabled=""/);
  expect(html).not.toContain("<footer");
});
