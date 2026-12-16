import { describe, expect, it } from "bun:test";

import { isValidLinkTarget } from "../src/studio/wysiwyg";

describe("link target validation", () => {
  it("accepts absolute http(s) URLs", () => {
    expect(isValidLinkTarget("https://example.com/page?a=1")).toBe(true);
    expect(isValidLinkTarget("http://localhost:8080/x")).toBe(true);
    expect(isValidLinkTarget("https://")).toBe(false);
  });

  it("accepts site-relative paths and internal references", () => {
    expect(isValidLinkTarget("/impressum")).toBe(true);
    expect(isValidLinkTarget("document:42")).toBe(true);
    expect(isValidLinkTarget("asset:7")).toBe(true);
    expect(isValidLinkTarget("document:0")).toBe(false);
    expect(isValidLinkTarget("tel:+41441234567")).toBe(true);
    expect(isValidLinkTarget("mailto:info@example.com")).toBe(true);
    expect(isValidLinkTarget("fax:+41441234567")).toBe(false);
    expect(isValidLinkTarget("/_tonkago/document/42")).toBe(true);
    expect(isValidLinkTarget("/asset/7")).toBe(true);
    expect(isValidLinkTarget("//evil.example/x")).toBe(false);
  });

  it("accepts anchors", () => {
    expect(isValidLinkTarget("#top")).toBe(true);
    expect(isValidLinkTarget("#section-2")).toBe(true);
    expect(isValidLinkTarget("#")).toBe(true);
    expect(isValidLinkTarget("#bad anchor")).toBe(false);
  });

  it("accepts mailto and tel", () => {
    expect(isValidLinkTarget("mailto:hello@example.com")).toBe(true);
    expect(isValidLinkTarget("tel:+41441234567")).toBe(true);
    expect(isValidLinkTarget("mailto:")).toBe(false);
  });

  it("rejects scripts and junk", () => {
    expect(isValidLinkTarget("")).toBe(false);
    expect(isValidLinkTarget("javascript:alert(1)")).toBe(false);
    expect(isValidLinkTarget("data:text/html,<script>1</script>")).toBe(false);
    expect(isValidLinkTarget("vbscript:x")).toBe(false);
    expect(isValidLinkTarget("https://exa mple.com")).toBe(false);
    expect(isValidLinkTarget("/pfad\\mit")).toBe(false);
  });

  it("accepts bare relative paths", () => {
    expect(isValidLinkTarget("seite.html")).toBe(true);
    expect(isValidLinkTarget("ordner/seite?x=1#anker")).toBe(true);
  });
});
