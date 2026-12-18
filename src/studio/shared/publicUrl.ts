// Public URL of a document for sharing: the main domain (first
// domain) of the site whose root contains the document, plus the path
// below that root. Documents of a site without a domain use the
// studio origin (the default site answers on any host).
import type { DocumentSite } from "../../api/documents";

// siteOfPath finds the site whose root is the closest parent of a path.
export function siteOfPath<T extends Pick<DocumentSite, "root_path">>(path: string, sites: T[]): { site: T | null; root: string } {
  let best: T | null = null;
  let bestRoot = "";
  for (const site of sites) {
    if (site.root_path === undefined || site.root_path === "") continue;
    const root = site.root_path.replace(/\/+$/, "");
    const inside = root === "" || path === root || path.startsWith(`${root}/`);
    if (inside && (best === null || root.length > bestRoot.length)) {
      best = site;
      bestRoot = root;
    }
  }
  return { site: best, root: bestRoot };
}

export function publicDocumentURL(
  path: string,
  sites: Pick<DocumentSite, "root_path" | "domains">[],
  origin: { protocol: string; host: string },
): string {
  const { site: best, root: bestRoot } = siteOfPath(path, sites);
  const relative = best && bestRoot !== "" ? path.slice(bestRoot.length) || "/" : path;
  const domain = best?.domains?.[0]?.trim();
  const base = domain ? `${origin.protocol}//${domain}` : `${origin.protocol}//${origin.host}`;
  const encoded = relative
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${base}${encoded}`;
}
