import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import ts from "typescript";

// Interface texts belong in translations/studio-*.csv. This test finds
// German texts written directly into the code, which every other language
// would show untranslated.
const root = join(import.meta.dir, "..");
const german = /[äöüÄÖÜß„]|\b(Bitte|Fehler|Speichern|Abbrechen|Entfernen|Einfügen|Leeren|Suche|Kein|Keine|Ungültig\w*|Datei|Ordner|Seite|Seiten|Bilder|Objekt|Objekte|Klasse|Titel|Ziel|Zeile|Spalte|Absatz|Zitat|Fett|Kursiv|Ohne|Versionen|Papierkorb|konnte|nicht|wird|muss|oder|und)\b/;
const allowed = new Set([
  // Language names in their own language.
  "studio/ui/LanguagePicker.tsx",
  "studio/i18n/index.ts",
  // Generated catalog.
  "studio/i18n/catalog.ts",
  // Known German messages of older servers, mapped to catalog keys.
  "studio/shared/messages.ts",
  // Replaces umlauts in generated keys.
  "studio/features/elements/propertyKey.ts",
  // Compares a change name that older servers send in German.
  "studio/features/documents/DocumentPromptPanel.tsx",
]);

function fixedTexts(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(join(root, "src", file), "utf8"), ts.ScriptTarget.Latest, true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const literal = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
    if (literal && german.test(node.text)) {
      found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} ${node.text.trim()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test("interface texts come from the translation catalogs", () => {
  const files = [...new Glob("**/*.{ts,tsx}").scanSync(join(root, "src"))]
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !allowed.has(file));
  expect(files.length).toBeGreaterThan(100);
  expect(files.flatMap(fixedTexts)).toEqual([]);
});

test("every translation key in the code exists in the catalog", () => {
  const catalog = readFileSync(join(root, "translations", "studio-en.csv"), "utf8");
  const keys = new Set(catalog.split(/\r?\n/).map((line) => line.split(";")[1]));
  const missing: string[] = [];
  for (const file of new Glob("**/*.{ts,tsx}").scanSync(join(root, "src"))) {
    for (const match of readFileSync(join(root, "src", file), "utf8").matchAll(/\bt\("([a-z_]+\.[a-z0-9_]+)"/g)) {
      if (!keys.has(match[1])) missing.push(`${file} ${match[1]}`);
    }
  }
  expect(missing).toEqual([]);
});
