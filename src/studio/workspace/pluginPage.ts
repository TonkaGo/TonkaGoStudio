// What a loaded bundle page tells the Studio about itself.
export interface PluginPage {
  route: string;
  /** Name for the tab, for example "Shop · Orders"; empty without a heading. */
  title: string;
}

/** The bundle of a plugin route: "shop" for /admin/plugins/shop/orders. */
export function bundleOf(route: number | string): string {
  return String(route).split(/[/?#]/)[3] ?? "";
}

const text = (element: Element | null | undefined): string => element?.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) ?? "";

/** Reads route and name of a page in the frame, null for any other address. */
export function readPluginPage(pathname: string, doc: Pick<Document, "querySelector">): PluginPage | null {
  if (!pathname.startsWith("/admin/plugins/") || /%2e|%2f|%5c/i.test(pathname)) return null;
  const heading = text(doc.querySelector("h1"));
  const section = text(doc.querySelector(".document-subnav-item-active .document-subnav-label"));
  return {
    route: pathname.replace(/\/+$/, ""),
    title: heading && section && heading !== section ? `${heading} · ${section}` : heading || section,
  };
}
