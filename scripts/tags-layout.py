import pathlib

# ---------- TagsTab: modal rename/create, plain tree ----------
p = pathlib.Path('src/studio/features/administration/TagsTab.tsx')
s = p.read_text(encoding='utf-8')

# state: editTarget (tag|null for rename modal) + createOpen (parent) replace draft/creating
old_state = """  const [editingId, setEditingId] = useState<number | null>(null);
  const [creatingParent, setCreatingParent] = useState<number | null | undefined>(undefined);
  const [draftName, setDraftName] = useState("");
  const [draftParent, setDraftParent] = useState<number | null>(null);"""
new_state = """  const [editingId, setEditingId] = useState<number | null>(null);
  const [renameTag, setRenameTag] = useState<Tag | null>(null);
  const [creatingParent, setCreatingParent] = useState<number | null | undefined>(undefined);
  const [draftName, setDraftName] = useState("");
  const [draftParent, setDraftParent] = useState<number | null>(null);"""
assert old_state in s
s = s.replace(old_state, new_state, 1)

old_handlers = """  const startCreate = (parentId: number | null) => {
    setEditingId(null);
    setCreatingParent(parentId);
    setDraftName("");
    setDraftParent(parentId);
    setMenu(null);
  };

  const startEdit = (tag: Tag) => {
    setEditingId(tag.id);
    setCreatingParent(undefined);
    setDraftName(tag.name);
    setDraftParent(tag.parent_id);
    setMenu(null);
  };"""
new_handlers = """  const startCreate = (parentId: number | null) => {
    setEditingId(null);
    setRenameTag(null);
    setCreatingParent(parentId);
    setDraftName("");
    setDraftParent(parentId);
    setMenu(null);
  };

  const startEdit = (tag: Tag) => {
    setEditingId(null);
    setCreatingParent(undefined);
    setRenameTag(tag);
    setDraftName(tag.name);
    setDraftParent(tag.parent_id);
    setMenu(null);
  };"""
assert old_handlers in s
s = s.replace(old_handlers, new_handlers, 1)

old_save = """  const save = async () => {
    if (!draftName.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: draftName.trim(),
        parent_id: draftParent,
        id: editingId ?? undefined,
      };
      await saveTag(csrfToken ?? "", payload);
      useToastStore.getState().push(editingId === null ? t("tags.created") : t("tags.saved"), "success");
      setEditingId(null);
      setCreatingParent(undefined);
      setDraftName("");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };"""
new_save = """  const save = async () => {
    if (!draftName.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: draftName.trim(),
        parent_id: draftParent,
        id: renameTag?.id,
      };
      await saveTag(csrfToken ?? "", payload);
      useToastStore.getState().push(renameTag ? t("tags.saved") : t("tags.created"), "success");
      setRenameTag(null);
      setCreatingParent(undefined);
      setDraftName("");
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };"""
assert old_save in s
s = s.replace(old_save, new_save, 1)

# renderNode: no inline edit form, plain row with indent via padding
old_render = s[s.find('  const renderNode ='):s.find('  return (\n    <div className="tags-tab tags-configurator">')]
new_render = """  const renderNode = (node: TagNode, depth: number): ReactNode => {
    const tag = node.tag;
    return (
      <li key={tag.id}>
        <div
          className="tag-config-row"
          style={{ paddingLeft: `${depth * 22}px` }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ x: event.clientX, y: event.clientY, tag });
          }}
        >
          {node.children.length > 0 ? (
            <span className="tag-config-toggle" aria-hidden>▾</span>
          ) : (
            <span className="tag-config-toggle" aria-hidden />
          )}
          <Icon name="label" aria-hidden />
          <span className="tag-config-name">{tag.name}</span>
        </div>
        {node.children.length > 0 && <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul>}
      </li>
    );
  };

"""
s = s.replace(old_render, new_render, 1)

# toolbar: search right aligned, away from tree; remove create form block
old_toolbar = """      <div className="tags-configurator-toolbar">
        <h2>{t("tags.title")}</h2>
        <button type="button" disabled={busy} onClick={() => startCreate(null)}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        <span className="tags-configurator-spacer" />
        <label className="tags-configurator-search">
          <Icon name="search" aria-hidden />
          <StudioInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>"""
new_toolbar = """      <div className="tags-configurator-toolbar">
        <h2>{t("tags.title")}</h2>
        <button type="button" disabled={busy} onClick={() => startCreate(null)}>
          <Icon name="add" aria-hidden /> {t("common.new")}
        </button>
        <span className="tags-configurator-spacer" />
        <label className="tags-configurator-search">
          <Icon name="search" aria-hidden />
          <StudioInput
            value={query}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {(creatingParent !== undefined || renameTag) && (
        <Modal
          title={renameTag ? t("tags.rename_title") : t("tags.new_title")}
          onClose={() => {
            setRenameTag(null);
            setCreatingParent(undefined);
            setDraftName("");
          }}
          footer={
            <>
              <button type="button" onClick={() => {
                setRenameTag(null);
                setCreatingParent(undefined);
                setDraftName("");
              }}>
                {t("common.cancel")}
              </button>
              <button type="button" className="primary" disabled={busy || !draftName.trim()} onClick={() => void save()}>
                {t("common.save")}
              </button>
            </>
          }
        >
          <StudioField label={t("tags.name_placeholder")} required>
            <StudioInput
              autoFocus
              value={draftName}
              aria-label={t("tags.name_placeholder")}
              onChange={(event) => setDraftName(event.target.value)}
              disabled={busy}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void save();
                }
              }}
            />
          </StudioField>
        </Modal>
      )}"""
assert old_toolbar in s
s = s.replace(old_toolbar, new_toolbar, 1)

old_form = s[s.find('      {creatingParent !== undefined && (\n        <form'):s.find('      <div className="tags-configurator-tree"')]
s = s.replace(old_form, '', 1)

# Modal import
if 'ui/Modal' not in s:
    s = s.replace('import { pushErrorToast, useToastStore } from "../../ui/toastStore";',
                  'import { pushErrorToast, useToastStore } from "../../ui/toastStore";\nimport { Modal } from "../../ui/Modal";', 1)
p.write_text(s, encoding='utf-8', newline='')
print('TAGS_TAB_LAYOUT_OK')
