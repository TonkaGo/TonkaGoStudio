import { expect, test } from "bun:test";
import { topDocumentID } from "../src/studio/tree/DocumentTree";

const site = (root_document_id: number, root_path: string, is_effective_default: boolean) => ({ root_document_id, root_path, is_effective_default });

test("the first row stays the top page when a website below is the default", () => {
  const roots = [{ id: 1, path: "/" }];
  expect(topDocumentID(roots, [site(1, "/", false), site(21, "/shop", true)])).toBe(1);
  expect(topDocumentID(roots, [])).toBe(1);
});

test("without a page at / the default home counts only as a top-level page", () => {
  expect(topDocumentID([{ id: 7, path: "/home" }], [site(7, "/home", true)])).toBe(7);
  expect(topDocumentID([{ id: 7, path: "/home" }], [site(9, "/home/shop", true)])).toBeNull();
});
