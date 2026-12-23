import { StagePages } from "./StagePages";
import { useEffect, useState } from "react";

import { listDocumentChildren, type Document } from "../../../api/documents";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { useOpenTab } from "../../workspace/tabRoutes";
import { FolderOverview } from "../../ui/FolderOverview";
import type { FolderOverviewItem } from "../../ui/FolderTiles";
import { Icon } from "../../ui/Icon";
import { pushErrorToast } from "../../ui/toastStore";
import { useDocumentMenu } from "./useDocumentMenu";

const DOCUMENT_ICONS: Record<string, string> = {
  folder: "folder",
  email: "mail",
  link: "link",
  snippet: "content_copy",
  document: "description",
};

// DocumentFolderView: the overview of a document folder — its direct
// children (pages, links, snippets, subfolders) as tiles or a list;
// a click opens the child. Properties live in the separate
// "eigenschaften" panel (ElementExtras), not here.
export function DocumentFolderView({ folderId, folderPath }: { folderId: number; folderPath: string }) {
  const t = useT();
  const openTab = useOpenTab();
  const [children, setChildren] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const menu = useDocumentMenu(() => setReloadTick((tick) => tick + 1));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void listDocumentChildren(folderId)
      .then((rows) => {
        if (!cancelled) setChildren(rows);
      })
      .catch((err) => {
        if (!cancelled) pushErrorToast(messageOf(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [folderId, reloadTick]);

  const typeLabel = (type: string) => {
    const key = `folder.document_type_${type}`;
    const label = t(key);
    return label === key ? type : label;
  };

  const items: FolderOverviewItem[] = children.map((child) => ({
    id: child.id,
    name: child.key || child.path,
    sub: child.path,
    typeLabel: typeLabel(child.type),
    isFolder: child.type === "folder",
    preview: (
      <span className={`folder-type-tile is-${child.type}`}>
        <Icon name={DOCUMENT_ICONS[child.type] ?? "description"} aria-hidden />
      </span>
    ),
    status: child.type === "folder" ? undefined : child.published ? (
      <span className="studio-pill is-success">{t("documents.published_badge")}</span>
    ) : (
      <span className="studio-pill">{t("folder.unpublished")}</span>
    ),
    meta: child.path,
    updatedAt: child.updated_at,
  }));

  const name = folderPath.split("/").filter(Boolean).pop() ?? "/";
  return (
    <>
    <FolderOverview
      key={folderId}
      kind="document"
      folderId={folderId}
      name={name}
      path={folderPath}
      items={items}
      actions={<StagePages pages={children} />}
      loading={loading}
      emptyText={t("documents.folder_empty")}
      onOpen={(item) => openTab({ kind: "document", title: item.sub ?? item.name, ref: item.id })}
      onItemContextMenu={(item, event) => {
        const child = children.find((candidate) => candidate.id === item.id);
        if (child) menu.open(child, event.clientX, event.clientY);
      }}
    />
    {menu.element}
    </>
  );
}
