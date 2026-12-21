// A native, in-memory reading list. No Studio imports or additional React.
export function init(sdk) {
  const ui = sdk.ui;
  if (ui?.version !== 1) return; // Keep the manifest's iframe navigation.
  const { h, t, useState } = sdk;
  const title = t("bundle.readinglist.Reading list");

  function ReadingList() {
    const [references, setReferences] = useState([]);
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [preview, setPreview] = useState(null);
    const [menu, setMenu] = useState(null);
    const rows = references.filter(row => String(row.id).includes(query.trim()));
    const size = 5;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    const current = Math.min(page, pages);
    return h("section", { className: "grid-tab", "aria-label": title },
      h("h2", null, title),
      h(ui.ReferenceInput, {
        fixedKind: "document", multiple: true, references, ariaLabel: title,
        onReferencesChange: next => { setPage(1); setReferences(next); },
      }),
      h(ui.StudioSearchInput, {
        value: query, "aria-label": t("common.search"), clearLabel: t("common.search"),
        onChange: event => { setPage(1); setQuery(event.target.value); },
      }),
      h(ui.DataGrid, {
        rows, rowKey: row => String(row.id), ariaLabel: title,
        columns: [{ key: "id", header: "ID", mono: true }],
        clientPage: { page: current, size },
        onRowOpen: setPreview,
        onRowContextMenu: (row, event) => setMenu({ row, x: event.clientX, y: event.clientY }),
        rowActions: row => h(ui.StudioButton, {
          icon: "visibility", onClick: () => setPreview(row),
        }, t("common.preview")),
      }),
      h(ui.StudioPager, { page: current, pages, onPage: setPage }),
      menu && h(ui.ContextMenu, {
        x: menu.x, y: menu.y, onClose: () => setMenu(null),
        items: [{ label: t("common.preview"), icon: "visibility", action: () => setPreview(menu.row) }],
      }),
      preview && h(ui.Modal, {
        title: t("common.preview"), size: "sm", onClose: () => setPreview(null),
      }, t("bundle.readinglist.Document {id}", { id: preview.id })),
    );
  }

  sdk.registerTab({ kind: "readinglist", title, render: () => h(ReadingList) });
  sdk.registerNav({ key: "readinglist", module: "readinglist", label: title, replacesPlugin: "readinglist" });
}
