// robots.txt helpers: the default text of the core, one-click templates,
// a syntax check and the "blocks everything" detection.

/** What the core serves for a site without its own robots.txt. */
export function defaultRobots(base: string): string {
  return `User-agent: *\nDisallow: /admin\n\nSitemap: ${base}/sitemap.xml\n`;
}

export type RobotsTemplate = "allow" | "block" | "admin";

/** Ready-made texts; the sitemap line points at the site's own domain. */
export function robotsTemplate(kind: RobotsTemplate, base: string): string {
  switch (kind) {
    case "block":
      return "User-agent: *\nDisallow: /\n";
    case "admin":
      return `User-agent: *\nDisallow: /admin\n\nSitemap: ${base}/sitemap.xml\n`;
    default:
      return `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
  }
}

export interface RobotsIssue {
  line: number;
  /** i18n key suffix (seo.lint_<code>). */
  code: "no_agent" | "unknown" | "sitemap_absolute" | "path" | "no_colon";
  severity: "error" | "warning";
}

const DIRECTIVES = new Set(["user-agent", "allow", "disallow", "sitemap", "crawl-delay", "host", "clean-param", "noindex"]);

/** Syntax check of a robots.txt: empty and comment lines are fine. */
export function lintRobots(text: string): RobotsIssue[] {
  const issues: RobotsIssue[] = [];
  let seenAgent = false;
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) return;
    const at = index + 1;
    const colon = line.indexOf(":");
    if (colon < 1) {
      issues.push({ line: at, code: "no_colon", severity: "error" });
      return;
    }
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (!DIRECTIVES.has(key)) {
      issues.push({ line: at, code: "unknown", severity: "warning" });
      return;
    }
    if (key === "user-agent") {
      seenAgent = true;
      return;
    }
    if (key === "sitemap") {
      if (!/^https?:\/\//i.test(value)) issues.push({ line: at, code: "sitemap_absolute", severity: "error" });
      return;
    }
    if (key === "allow" || key === "disallow") {
      if (!seenAgent) issues.push({ line: at, code: "no_agent", severity: "error" });
      if (value !== "" && !value.startsWith("/") && !value.startsWith("*")) {
        issues.push({ line: at, code: "path", severity: "warning" });
      }
    }
  });
  return issues;
}

/**
 * True when the generic "User-agent: *" group disallows the whole site
 * (a lone "Disallow: /" without a counter-rule).
 */
export function blocksEverything(text: string): boolean {
  let inStar = false;
  let disallowAll = false;
  let allows = false;
  let groupStart = true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!groupStart) inStar = false;
      if (value === "*") inStar = true;
      groupStart = true;
      continue;
    }
    groupStart = false;
    if (!inStar) continue;
    if (key === "disallow" && value === "/") disallowAll = true;
    if (key === "allow" && value !== "") allows = true;
  }
  return disallowAll && !allows;
}
