// Preview of a page in different device sizes.
import { useCallback, useEffect, useRef } from "react";

export type PreviewDevice = "mobile-landscape" | "mobile-portrait" | "tablet" | "desktop";

export const previewDevices = (t: (text: string) => string): { key: PreviewDevice; label: string; title: string; icon: string }[] => [
  { key: "mobile-landscape", label: t("documents.device_mobile_landscape"), title: t("documents.device_mobile_landscape_title"), icon: "stay_current_landscape" },
  { key: "mobile-portrait", label: t("documents.device_mobile_portrait"), title: t("documents.device_mobile_portrait_title"), icon: "smartphone" },
  { key: "tablet", label: t("documents.device_tablet"), title: t("documents.device_tablet_title"), icon: "tablet_mac" },
  { key: "desktop", label: t("documents.device_desktop"), title: t("documents.device_desktop_title"), icon: "desktop_windows" },
];

// PreviewFrame toggles the editor-style editable outline inside the
// same-origin preview iframe (dashed outline + name label per
// marker); the eye itself lives in the settings rail above.
export function PreviewFrame({ src, title, editablesVisible }: { src: string; title: string; editablesVisible: boolean }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const apply = useCallback(() => {
    try {
      const doc = frameRef.current?.contentDocument;
      if (!doc) return;
      doc.documentElement.classList.toggle("tonkago-editables-visible", editablesVisible);
      let style = doc.getElementById("tonkago-preview-editables-style") as HTMLStyleElement | null;
      if (!style) {
        style = doc.createElement("style");
        style.id = "tonkago-preview-editables-style";
        style.textContent = `
          html.tonkago-editables-visible [data-tonkago-editable] {
            outline: 1px dashed #9aa3ab !important; outline-offset: 2px;
          }
          html.tonkago-editables-visible [data-tonkago-editable]:hover,
          html.tonkago-editables-visible [data-tonkago-editable]:focus-within {
            outline-color: #7c3aed !important;
          }
          html.tonkago-editables-visible [data-tonkago-editable]::after {
            content: attr(data-tonkago-editable);
            position: absolute; left: 0; top: -1.15em;
            padding: 1px 5px; border-radius: 3px;
            background: #6b7280; color: #fff;
            font: 10px/1.4 system-ui, sans-serif; white-space: nowrap;
            opacity: 1;
          }
        `;
        doc.head.appendChild(style);
      }
      doc.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((marker) => {
        if (getComputedStyle(marker).position === "static") {
          marker.style.position = "relative";
        }
      });
    } catch {
      // Cross-origin or not loaded yet: the onLoad handler reapplies.
    }
  }, [editablesVisible]);
  useEffect(apply, [apply, src]);
  return (
    <iframe
      ref={frameRef}
      className="document-preview-frame"
      src={src}
      title={title}
      onLoad={apply}
    />
  );
}
