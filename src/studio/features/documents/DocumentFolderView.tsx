import { useEffect, useState } from "react";

import { listDocumentChildren, type Document } from "../../../api/documents";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { useOpenTab } from "../../workspace/tabRoutes";
import { Icon } from "../../ui/Icon";
import { pushErrorToast } from "../../ui/toastStore";

// DocumentFolderView is the ReferenceCMS-style overview of a document
// folder: the direct children (pages, links, subfolders) as a
// compact table — row click opens the child. Properties live in
// the separate "eigenschaften" panel (ElementExtras), not here.
export function DocumentFolderView({
  folderId,
  folderPath,
}: {
  folderId: number;
  folderPath: string;
}) {
  const t = useT();
  const openTab = useOpenTab();
  const [children, setChildren] = useState<Document[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setChildren([]);
    setError(null);
    void listDocumentChildren(folderId)
      .then((rows) => {
        if (!cancelled) setChildren(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(messageOf(err));
          pushErrorToast(messageOf(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [folderId]);

  const iconFor = (type: Document["type"]) =>
    type === "folder"
      ? "folder"
      : type === "email"
        ? "mail"
        : type === "link"
          ? "link"
          : type === "snippet"
            ? "content_copy"
            : "description";

  return (
    <div className="grid-tab document-folder-view">
      <p className="hint">
        <Icon name="folder" aria-hidden /> {folderPath} · {children.length}{" "}
        {t("documents.folder_children")}
      </p>
      <p className="hint">{t("documents.folder_hint")}</p>
      {error && <p role="alert">{error}</p>}
      <table className="grid-table">
        <thead>
          <tr>
            <th>{t("common.name")}</th>
            <th>{t("documents.type_column")}</th>
            <th>{t("objects.published_column")}</th>
            <th>{t("common.modified")}</th>
          </tr>
        </thead>
        <tbody>
          {[...children]
            .sort((a, b) => {
              const af = a.type === "folder" ? 0 : 1;
              const bf = b.type === "folder" ? 0 : 1;
              if (af !== bf) return af - bf;
              return a.key.localeCompare(b.key);
            })
            .map((child) => (
              <tr
                key={child.id}
                onClick={() =>
                  openTab({ kind: "document", title: child.path, ref: child.id })
                }
              >
                <td>
                  <Icon name={iconFor(child.type)} aria-hidden /> {child.key}
                  <span className="document-folder-path"> {child.path}</span>
                </td>
                <td>{child.type}</td>
                <td>{child.published ? "●" : "○"}</td>
                <td>{child.updated_at ? new Date(child.updated_at).toLocaleString() : ""}</td>
              </tr>
            ))}
          {children.length === 0 && !error && (
            <tr>
              <td colSpan={4} className="grid-empty">
                {t("documents.folder_empty")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
