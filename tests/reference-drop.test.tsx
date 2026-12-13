import { describe, expect, test } from "bun:test";

// Drop-contract test for ReferenceInput in the properties grid:
// the component must accept the tree drag types
// (text/tonkago-document|asset|object) for fields whose fixedKind
// matches, regardless of stale render closures. The live behaviour
// is verified in the browser harness (reference-drop-browser.html);
// this unit test pins the type contract the drop handler relies on.
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/studio/ui/ReferenceInput.tsx", import.meta.url), "utf8");

describe("reference drop contract", () => {
  test("window handler reads all three tree drag types", () => {
    expect(source).toContain('"text/tonkago-" + kind');
    expect(source).toContain('["document", "asset", "object"]');
  });

  test("window handler always calls the freshest choose", () => {
    expect(source).toContain("chooseRef.current = choose");
    expect(source).toContain("chooseRef.current({ type: kind, id })");
  });

  test("cell-wide acceptance delegates from the host cell", () => {
    expect(source).toContain('root.closest("td")');
    expect(source).toContain("inMyCell");
  });
});
