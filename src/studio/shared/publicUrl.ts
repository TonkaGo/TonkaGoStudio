// Public URL of a document for sharing: the main domain (first
// domain) of the site whose root contains the document, plus the path
// below that root. Documents of a site without a domain use the
// studio origin (the default site answers on any host).
import type { DocumentSite } from "../../api/documents";

export function publicDocumentURL(
  path: string,
  sites: Pick<DocumentSite, "root_path" | "domains">[],
  origin: { protocol: string; host: string },
): string {
  let best: Pick<DocumentSite, "root_path" | "domains"> | null = null;
  let bestRoot = "";
  for (const site of sites) {
    const root = (site.root_path ?? "").replace(/\/+$/, "");
    if (site.root_path === undefined || site.root_path === "") continue;
    const inside = root === "" || path === root || path.startsWith(`${root}/`);
    if (inside && (best === null || root.length > bestRoot.length)) {
      best = site;
      bestRoot = root;
    }
  }
  const relative = best && bestRoot !== "" ? path.slice(bestRoot.length) || "/" : path;
  const domain = best?.domains?.[0]?.trim();
  const base = domain ? `${origin.protocol}//${domain}` : `${origin.protocol}//${origin.host}`;
  const encoded = relative
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${base}${encoded}`;
}
