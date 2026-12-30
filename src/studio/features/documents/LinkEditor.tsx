// Editor for documents of the type link.
import { useEffect, useState } from "react";

import { getAsset, type Asset } from "../../../api/assets";
import { getDocument, updateDocumentSettings, type Document } from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { ElementSelector } from "../../ui/ElementSelector";
import { Icon } from "../../ui/Icon";
import { StudioButton } from "../../ui/StudioButton";
import { StudioInput } from "../../ui/StudioFormElements";
import { showLinkDrop } from "../../ui/dragDrop";
import { pushErrorToast } from "../../ui/toastStore";
import type { DocumentSettings, LinkMode } from "./documentSettings";

// LinkEditor is the editor-style link editor: choose URL, E-Mail,
// Seite or Asset as target. Internal targets are set by dragging a
// document or asset in; only the ID is stored, the display shows the
// current path so moves and renames keep the link working.
export function LinkEditor({ document, settings, onPatch, onSaved }: {
  document: Document;
  settings: DocumentSettings;
  onPatch: (patch: Partial<DocumentSettings>) => void;
  onSaved: () => void;
}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [mode, setMode] = useState<LinkMode>(() =>
    settings.link_document_id !== null ? "document"
      : settings.link_asset_id !== null ? "asset"
      : settings.link_target.toLowerCase().startsWith("mailto:") ? "mailto"
      : "url",
  );
  const [targetPath, setTargetPath] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);

  // Resolve the display name of the internal target (path of the
  // document or filename of the asset).
  useEffect(() => {
    if (mode === "document" && settings.link_document_id !== null) {
      void getDocument(settings.link_document_id)
        .then((row) => setTargetPath(row.path))
        .catch(() => setTargetPath(t("documents.target_fallback", { id: settings.link_document_id ?? "" })));
    } else if (mode === "asset" && settings.link_asset_id !== null) {
      void getAsset(settings.link_asset_id)
        .then((row: Asset) => setTargetPath(row.path || row.filename))
        .catch(() => setTargetPath(`Asset #${settings.link_asset_id}`));
    } else {
      setTargetPath("");
    }
  }, [mode, settings.link_document_id, settings.link_asset_id]);

  const switchMode = (next: LinkMode) => {
    setMode(next);
    onPatch({ link_document_id: null, link_asset_id: null, link_target: "" });
  };

  const url = mode === "mailto" ? settings.link_target.replace(/^mailto:/i, "") : settings.link_target;
  const setURL = (value: string) => {
    onPatch({ link_target: mode === "mailto" && value.trim() !== "" ? `mailto:${value.trim()}` : value });
  };

  const save = async () => {
    setBusy(true);
   ;
    try {
      await updateDocumentSettings(csrfToken ?? "", document.id, settings);
      onSaved();
    } catch (err) {
      pushErrorToast(messageOf(err));;
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    const documentID = Number(event.dataTransfer.getData("text/tonkago-document"));
    const assetID = Number(event.dataTransfer.getData("text/tonkago-asset"));
    if (documentID) {
      setMode("document");
      onPatch({ link_document_id: documentID, link_asset_id: null, link_target: "" });
    } else if (assetID) {
      setMode("asset");
      onPatch({ link_asset_id: assetID, link_document_id: null, link_target: "" });
    }
  };

  return (
    <div className="link-editor">
      <h3><Icon name="link" /> {t("documents.link_target")}</h3>
      <div className="class-groups">
        {([
          ["url", "public", "URL"],
          ["mailto", "mail", t("documents.kind_email")],
          ["document", "description", t("documents.kind_page")],
          ["asset", "image", "Asset"],
        ] as const).map(([option, icon, label]) => (
          <button
            key={option}
            type="button"
            className={`class-option ${mode === option ? "class-option-selected" : ""}`}
            onClick={() => switchMode(option)}
          >
            <Icon name={icon} /> {label}
          </button>
        ))}
      </div>
      {(mode === "url" || mode === "mailto") && (
        <label className="field">
          <span>{mode === "url" ? "URL (http/https)" : t("documents.email_address")}</span>
          <StudioInput
            value={url}
            placeholder={mode === "url" ? "https://example.com" : "name@example.com"}
            onChange={(event) => setURL(event.target.value)}
          />
        </label>
      )}
      {(mode === "document" || mode === "asset") && (
        <div
          className="link-dropzone"
          onDragOver={showLinkDrop}
          onDrop={onDrop}
        >
          {targetPath ? (
            <span>
              <Icon name={mode === "document" ? "description" : "image"} />{" "}
              <code>{targetPath}</code>
              <small> {t("documents.linked_by_id")}{mode === "document" ? settings.link_document_id : settings.link_asset_id}</small>
            </span>
          ) : (
            <span className="hint">{t("documents.link_drop_hint")}</span>
          )}
          <button type="button" onClick={() => setSelectorOpen(true)}>
            {mode === "document" ? t("documents.pick_page") : t("documents.pick_asset")}
          </button>
        </div>
      )}
      <ElementSelector
        open={selectorOpen}
        kinds={mode === "document" ? ["document"] : ["asset"]}
        title={mode === "document" ? t("documents.link_pick_page") : t("documents.link_pick_asset")}
        onClose={() => setSelectorOpen(false)}
        onPick={(kind, id) => {
          if (kind === "document") {
            setMode("document");
            onPatch({ link_document_id: id, link_asset_id: null, link_target: "" });
          } else {
            setMode("asset");
            onPatch({ link_asset_id: id, link_document_id: null, link_target: "" });
          }
        }}
      />
            <div className="actions">
        <StudioButton variant="primary" disabled={busy} onClick={() => void save()}>
          {t("documents.save_link")}
        </StudioButton>
      </div>
    </div>
  );
}
