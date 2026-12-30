import { useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";
import { downloadBlob } from "../../shared/gridBatch";
import { messageOf } from "../../shared/messages";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { ReloadButton } from "../../ui/ReloadButton";
import { pushErrorToast } from "../../ui/toastStore";
import { logDownload, type LogFormat, type LogSource } from "./logDownload";

interface LogFooterProps<R> extends LogSource<R> {
  name: string;
  disabled: boolean;
  onReload: () => unknown;
}

export function LogFooterTools<R extends { id: number }>({ name, disabled, onReload, ...source }: LogFooterProps<R>) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const download = async (format: LogFormat) => {
    if (disabled || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      const file = await logDownload(source, format, controller.signal);
      if (!controller.signal.aborted) downloadBlob(`${name}.${format}`, file);
    } catch (error) {
      if (!controller.signal.aborted) pushErrorToast(messageOf(error));
    } finally {
      active.current = null;
      setBusy(false);
    }
  };

  return (
    <>
      <ReloadButton onReload={onReload} />
      <FooterMoreMenu
        label={busy ? t("common.loading") : t("documents.more")}
        disabled={disabled || busy}
        items={(["csv", "json"] as const).map(format => ({
          label: `${t("assets.download")} (${format.toUpperCase()})`,
          icon: "download",
          onClick: () => void download(format),
        }))}
      />
    </>
  );
}
