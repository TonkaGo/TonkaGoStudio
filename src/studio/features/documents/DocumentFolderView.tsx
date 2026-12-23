import { StagePages } from "./StagePages";
import { useCallback, useEffect, useRef, useState } from "react";

import { listDocumentChildren, type Document } from "../../../api/documents";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { useOpenTab } from "../../workspace/tabRoutes";
import { EMPTY_DOCUMENT_FILTER, matchesDocument, parseDocumentFilter, type DocumentGridFilterState } from "../../shared/gridFilters";
import { DateTimePicker } from "../../ui/DateTimePicker";
import { FolderOverview } from "../../ui/FolderOverview";
import type { FolderOverviewItem } from "../../ui/FolderTiles";
import { GridFilterControl } from "../../ui/GridFilterControl";
import { Icon } from "../../ui/Icon";
import { StudioSelect } from "../../ui/StudioSelect";
import { TagSelect } from "../../ui/TagSelect";
import { pushErrorToast } from "../../ui/toastStore";
import { useGridRefresh } from "../../ui/useGridRefresh";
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
  const [filter, setFilter] = useState(EMPTY_DOCUMENT_FILTER);
  const [page, setPage] = useState(1);
  const latest = useRef(0);
  const { tag } = filter;

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const rows = await listDocumentChildren(folderId, tag);
      if (latest.current === request) setChildren(rows);
    } catch (err) {
      if (latest.current === request) pushErrorToast(messageOf(err));
    } finally {
      if (latest.current === request) setLoading(false);
    }
  }, [folderId, tag]);
  const menu = useDocumentMenu(() => void load());

  useEffect(() => {
    void load();
    return () => { latest.current++; };
  }, [load]);
  useGridRefresh(() => void load());

  const applyFilter = (next: DocumentGridFilterState) => {
    setPage(1);
    setFilter(next);
  };
  const typeLabel = (type: string) => {
    const key = `folder.document_type_${type}`;
    const label = t(key);
    return label === key ? type : label;
  };

  const typeOptions = [
    { value: "", label: t("common.all") },
    ...Object.keys(DOCUMENT_ICONS).map((type) => {
      const count = children.filter((child) => child.type === type).length;
      return { value: type, label: count ? `${typeLabel(type)} · ${count}` : typeLabel(type) };
    }),
  ];
  const { q, type, ...extra } = filter;
  const activeExtras = Object.values(extra).filter(Boolean).length;
  const filtered = !!q.trim() || !!type || activeExtras > 0;

  const items: FolderOverviewItem[] = children.filter((child) => matchesDocument(child, filter, typeLabel(child.type))).map((child) => ({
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
      query={q}
      onQuery={(next) => applyFilter({ ...filter, q: next })}
      page={page}
      onPage={setPage}
      filters={(
        <>
          <StudioSelect value={type} ariaLabel={t("common.type")} options={typeOptions} onChange={(next) => applyFilter({ ...filter, type: next })} />
          <GridFilterControl<DocumentGridFilterState>
            grid="document"
            value={{ ...filter, q: q.trim() }}
            empty={EMPTY_DOCUMENT_FILTER}
            active={activeExtras}
            parse={parseDocumentFilter}
            onApply={applyFilter}
          >
            {(draft, change) => (
              <>
                <div className="field">
                  <span>{t("common.type")}</span>
                  <StudioSelect value={draft.type} ariaLabel={t("common.type")} options={typeOptions} onChange={(next) => change({ type: next })} />
                </div>
                <div className="field">
                  <span>{t("objects.published_column")}</span>
                  <StudioSelect
                    value={draft.published}
                    ariaLabel={t("objects.published_column")}
                    options={[{ value: "", label: t("common.all") }, { value: "true", label: t("common.published") }, { value: "false", label: t("common.unpublished") }]}
                    onChange={(next) => change({ published: next as DocumentGridFilterState["published"] })}
                  />
                </div>
                <div className="field">
                  <span>{t("grid.tag")}</span>
                  <TagSelect value={draft.tag} emptyLabel={t("common.all")} ariaLabel={t("grid.tag")} onChange={(next) => change({ tag: next })} />
                </div>
                <div className="field">
                  <span>{t("grid.updated_from")}</span>
                  <DateTimePicker value={draft.updated_from} ariaLabel={t("grid.updated_from")} onChange={(date) => change({ updated_from: date ?? "" })} />
                </div>
                <div className="field">
                  <span>{t("grid.updated_to")}</span>
                  <DateTimePicker value={draft.updated_to} ariaLabel={t("grid.updated_to")} onChange={(date) => change({ updated_to: date ?? "" })} />
                </div>
              </>
            )}
          </GridFilterControl>
        </>
      )}
      actions={<StagePages pages={children} />}
      loading={loading}
      emptyText={t(filtered ? "folder.no_match" : "documents.folder_empty")}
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
