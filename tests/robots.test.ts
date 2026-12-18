import { describe, expect, test } from "bun:test";

import { blocksEverything, defaultRobots, lintRobots, robotsTemplate } from "../src/studio/features/seo/robots";

describe("robots templates", () => {
  test("default and templates point at the site's sitemap", () => {
    expect(defaultRobots("https://a.test")).toContain("Sitemap: https://a.test/sitemap.xml");
    expect(robotsTemplate("block", "https://a.test")).toBe("User-agent: *\nDisallow: /\n");
    expect(robotsTemplate("allow", "https://a.test")).toContain("Allow: /");
    expect(robotsTemplate("admin", "https://a.test")).toContain("Disallow: /admin");
  });
});

describe("lintRobots", () => {
  test("accepts a clean file with comments", () => {
    expect(lintRobots("# all\nUser-agent: *\nDisallow: /admin\nAllow: /\nSitemap: https://a.test/sitemap.xml\n")).toEqual([]);
  });

  test("flags rules before a user-agent, bad sitemaps and unknown directives", () => {
    const issues = lintRobots("Disallow: /x\nUser-agent: *\nSitemap: /sitemap.xml\nFoo: bar\njunk");
    expect(issues.map((issue) => `${issue.line}:${issue.code}`)).toEqual(["1:no_agent", "3:sitemap_absolute", "4:unknown", "5:no_colon"]);
  });

  test("warns about paths without a leading slash", () => {
    expect(lintRobots("User-agent: *\nDisallow: admin").map((issue) => issue.code)).toEqual(["path"]);
    expect(lintRobots("User-agent: *\nDisallow:")).toEqual([]);
  });
});

describe("blocksEverything", () => {
  test("only the generic group counts", () => {
    expect(blocksEverything("User-agent: *\nDisallow: /")).toBe(true);
    expect(blocksEverything("User-agent: *\nDisallow: /\nAllow: /public")).toBe(false);
    expect(blocksEverything("User-agent: Googlebot\nDisallow: /")).toBe(false);
    expect(blocksEverything("User-agent: *\nDisallow: /admin")).toBe(false);
    expect(blocksEverything("")).toBe(false);
  });
});
