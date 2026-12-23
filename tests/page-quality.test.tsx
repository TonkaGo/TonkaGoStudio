import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PageQuality, pageQuality } from "../src/studio/features/documents/PageQuality";

const page = { seo_title: "Team", seo_description: "Meet the team", nav_name: "Team", nav_hidden: false };

test("quality uses the current values and excludes hidden navigation", () => {
  expect(pageQuality(page).percent).toBe(100);
  const draft = { ...page, nav_name: "  " };
  expect(pageQuality(draft).percent).toBe(67);
  expect(pageQuality({ ...draft, nav_hidden: true }).percent).toBe(100);
  expect(pageQuality({ ...draft, seo_title: "", seo_description: "\t" }).percent).toBe(0);
});

test("quality follows the sidebar length recommendations", () => {
  const atLimit = { ...page, seo_title: "a".repeat(60), seo_description: "b".repeat(160) };
  expect(pageQuality(atLimit).percent).toBe(100);
  expect(pageQuality({ ...atLimit, seo_title: atLimit.seo_title + "a" }).checks[0]?.over).toBe(true);
  expect(pageQuality({ ...atLimit, seo_description: atLimit.seo_description + "b" }).checks[1]?.over).toBe(true);
});

test("the footer starts collapsed and reports problems without revealing field contents", () => {
  const html = renderToStaticMarkup(<PageQuality settings={{ ...page, seo_title: "", nav_hidden: true }} />);
  expect(html).toContain("Page quality: 50%");
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("Missing");
  expect(html).not.toContain(page.seo_description);
  expect(html).not.toContain("Navigation name");
});
