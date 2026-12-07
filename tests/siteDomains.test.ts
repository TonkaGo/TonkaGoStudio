import { expect, test } from "bun:test";
import { siteDomainList } from "../src/studio/tree/DocumentTree";

test("keeps the main domain first and preserves additional domain order", () => {
  expect(siteDomainList(" example.com ", "www.example.com\n\n alias.example.com ")).toEqual([
    "example.com", "www.example.com", "alias.example.com",
  ]);
});

test("does not turn an additional domain into the main domain", () => {
  expect(siteDomainList("", "")).toEqual([]);
  expect(() => siteDomainList(" ", "www.example.com")).toThrow("Hauptdomain");
});
