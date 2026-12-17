import { describe, expect, test } from "bun:test";

import { publicDocumentURL } from "../src/studio/shared/publicUrl";

const sites = [
  { root_path: "/", domains: [] },
  { root_path: "/test-auto", domains: ["demo.com", "demo.ch"] },
];
const origin = { protocol: "https:", host: "cms.example.com" };

describe("publicDocumentURL", () => {
  test("document of a domain site uses its main domain and the path below the root", () => {
    expect(publicDocumentURL("/test-auto/kontakt", sites, origin)).toBe("https://demo.com/kontakt");
    expect(publicDocumentURL("/test-auto", sites, origin)).toBe("https://demo.com/");
  });
  test("default site without domain uses the studio origin", () => {
    expect(publicDocumentURL("/ueber-uns/team", sites, origin)).toBe("https://cms.example.com/ueber-uns/team");
  });
  test("prefix must end at a path segment", () => {
    expect(publicDocumentURL("/test-auto-2", sites, origin)).toBe("https://cms.example.com/test-auto-2");
  });
  test("segments are encoded", () => {
    expect(publicDocumentURL("/test-auto/über uns", sites, origin)).toBe("https://demo.com/%C3%BCber%20uns");
  });
  test("without sites the path is kept", () => {
    expect(publicDocumentURL("/a", [], { protocol: "http:", host: "localhost:8080" })).toBe("http://localhost:8080/a");
  });
});
