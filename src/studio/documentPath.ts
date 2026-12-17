// documentPageURL turns a stored document path into a same-origin URL:
// each segment is percent-encoded, so a path such as "//evil.example"
// or one with "?" or "#" cannot leave the site or change the query.
export function documentPageURL(path: string): string | null {
  const segments = (path || "/").split("/").map((segment) => encodeURIComponent(segment));
  const encoded = "/" + segments.filter((segment, index) => index > 0 || segment !== "").join("/");
  try {
    const url = new URL(encoded.replace(/^\/+/, "/"), window.location.origin);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

// openDocumentPage opens a document's public page in a new window.
export function openDocumentPage(path: string): void {
  const url = documentPageURL(path);
  if (url) window.open(url, "_blank", "noopener");
}
