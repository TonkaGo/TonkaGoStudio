// UrlChip: a target rendered as a link chip (like the redirect
// targets in the editor tables). Local paths resolve against the
// given domain (site main domain); absolute http(s) targets pass
// through untouched. Reusable wherever an internal target URL is
// shown (redirects today, link documents later).

export interface UrlChipProps {
  /** The stored target: a local absolute path or an absolute URL. */
  target: string;
  /** Main domain of the site the target resolves on ("" = relative). */
  domain?: string;
  /** Request scheme for the resolved absolute URL. */
  scheme?: string;
}

export function targetHref(target: string, domain?: string, scheme = "http://"): string {
  if (/^https?:\/\//i.test(target)) {
    return target;
  }
  if (!domain) {
    return target;
  }
  return `${scheme}${domain}${target}`;
}

export function UrlChip({ target, domain, scheme }: UrlChipProps) {
  return (
    <a className="url-chip" href={targetHref(target, domain, scheme)} target="_blank" rel="noreferrer">
      {target}
    </a>
  );
}
