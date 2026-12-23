import { useRef, useState, useEffect } from "react";
import { getAsset } from "../../../api/assets";
import { documentGrid, getDocument } from "../../../api/documents";
import { parseRef } from "../../linkRefs";
import { useT } from "../../i18n";
import { StudioButton } from "../../ui/StudioButton";
import { inspectContent, type Findings } from "./contentQuality";

export function ContentChecks({ read, site, path, revision, onIssues }: {
  onIssues: (count: number) => void;
  read: () => Document | null; site: number; path: string; revision: unknown;
}) {
  const t = useT();
  const [report, show] = useState<Findings>();
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    show(undefined);
    onIssues(0);
    setBusy(false);
    setUnavailable(false);
    return () => { generation.current++; };
  }, [revision, site, path, onIssues]);
  const check = async () => {
    const doc = read();
    setUnavailable(!doc);
    if (!doc) return;
    const current = ++generation.current;
    setBusy(true);
    try {
      const { result, refs } = inspectContent(doc, path);
      for (const [value, label] of refs.splice(0, 24)) {
        if (current !== generation.current) return;
        const ref = parseRef(value.split(/[?#]/)[0]);

        try {
          if (!ref) {
            const pathname = decodeURI(value.split(/[?#]/)[0]).replace(/\/$/, "") || "/";
            const { items } = await documentGrid({ q: pathname, per_page: 25 });
            const target = items.find(item => item.site_id === site && item.path === pathname);
            if (!target) { result.unknown.push(label); continue; }
            if (!target.published || !["document", "link"].includes(target.type)) { result.invalid.push(label); continue; }
          } else if (ref.kind === "document") {
            const target = await getDocument(ref.id);
            if (target.site_id !== site) { result.unknown.push(label); continue; }
            if (!target.published || !["document", "link"].includes(target.type)) { result.invalid.push(label); continue; }
          } else if ((await getAsset(ref.id)).type === "folder") { result.invalid.push(label); continue; }
          result.checked++;
        } catch { result.unknown.push(label); }
      }
      result.unknown.push(...refs.map(([, label]) => label));
      if (current === generation.current) { show(result); onIssues(result.invalid.length); }
    } finally { if (current === generation.current) setBusy(false); }
  };
  return (
    <section>
      <StudioButton icon="fact_check" aria-busy={busy} aria-disabled={busy} onClick={() => { if (!busy) void check(); }}>{busy ? t("common.loading") : t("quality.inspect")}</StudioButton>
      {unavailable && <p role="status">{t("editor.wait_loaded")}</p>}
      {report && <div aria-live="polite">
        <p>{t("quality.checked")} · {report.checked}</p>
        {(["invalid", "unknown", "empty", "bricks", "alt"] as const).map(key => report[key].length > 0 && (
          <details key={key} open={key === "invalid"}>
            <summary>{t("quality." + key)} · {report[key].length}</summary>
            <ul>{report[key].map((name, i) => <li key={i}>{name}</li>)}</ul>
          </details>
        ))}
      </div>}
    </section>
  );
}
