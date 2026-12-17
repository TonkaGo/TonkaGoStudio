import { describe, expect, test } from "bun:test";

import type { ElementNoteEntry } from "../src/api/elements";
import { filterNotes } from "../src/studio/features/administration/NotesOverviewTab";

const note = (id: number, patch: Partial<ElementNoteEntry>): ElementNoteEntry => ({
  id,
  element_kind: "document",
  element_id: id,
  type: "notice",
  title: "",
  description: "",
  path: "/",
  created_at: "2026-12-17T10:00:00Z",
  ...patch,
});

describe("filterNotes", () => {
  const rows = [
    note(1, { type: "seo", title: "Meta fehlt", path: "/shop/produkt", username: "anna" }),
    note(2, { type: "warning", title: "Preis prüfen", description: "vor Launch", path: "/shop" }),
    note(3, { type: "seo", title: "Alt-Texte", path: "/blog", username: "ben" }),
  ];

  test("no filter keeps everything", () => {
    expect(filterNotes(rows, "", "  ")).toHaveLength(3);
  });

  test("filters by type", () => {
    expect(filterNotes(rows, "seo", "").map((row) => row.id)).toEqual([1, 3]);
  });

  test("searches title, description, path and author", () => {
    expect(filterNotes(rows, "", "launch").map((row) => row.id)).toEqual([2]);
    expect(filterNotes(rows, "", "/shop").map((row) => row.id)).toEqual([1, 2]);
    expect(filterNotes(rows, "", "BEN").map((row) => row.id)).toEqual([3]);
  });

  test("combines type and text", () => {
    expect(filterNotes(rows, "seo", "shop").map((row) => row.id)).toEqual([1]);
  });
});
