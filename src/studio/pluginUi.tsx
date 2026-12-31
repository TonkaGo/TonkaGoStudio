import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DataGrid, type GridColumn } from "./ui/DataGrid";
import { loadStudioTranslations, useT } from "./i18n";
import { enhanceFileInput, keepPageOnFileDrop } from "./pluginFile";
import { forwardNotice } from "./pluginNotice";
import { enhanceSelect, controlLabel } from "./pluginSelect";
import { callPluginApi, type PickedElement } from "./pluginBridge";
import { bindDragFeedback } from "./ui/dragDrop";
import { LanguagePicker } from "./ui/LanguagePicker";
import type { ElementSelectorKind } from "./ui/ElementSelector";
import { ReferenceInput, resolveReference } from "./ui/ReferenceInput";
import { StudioButton } from "./ui/StudioButton";
import { StudioSearchInput } from "./ui/StudioFormElements";
import { useToastStore } from "./ui/toastStore";

// Only enhance explicitly marked controls. The server markup is also the
// fallback for hosts without this entry point. Never parse cell HTML.
function RichCell({ cell }: { cell: HTMLTableCellElement }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const host = ref.current!;
    host.append(...cell.childNodes);
    return () => { cell.append(...host.childNodes); };
  }, [cell]);
  return <span ref={ref} className={cell.className}
    onKeyDown={event => { if (event.target !== event.currentTarget) event.stopPropagation(); }} />;
}

function attachGrid(table: HTMLTableElement) {
  const head = table.tHead?.rows[0];
  const body = table.tBodies[0];
  if (!head || !body || table.hidden) return;
  const mount = document.createElement("div");
  mount.className = "studio-plugin-grid";
  table.after(mount);
  const root = createRoot(mount);
  const labels = Array.from(head.cells, cell => cell.textContent?.trim() || "");
  type Row = { key: string; cells: HTMLTableCellElement[]; rich: boolean[]; values: string[] };
  const columns: GridColumn<Row>[] = labels.map((header, index) => ({
    header, key: String(index), sortable: Boolean(header) && !head.cells[index].hasAttribute("data-actions"),
    value: row => row.values[index],
    render: row => row.rich[index]
      ? <RichCell cell={row.cells[index]} /> : row.values[index],
  }));
  // Keep snapshots by row identity. Rich content lives in React while
  // mounted, so reading a retained cell again would lose its sort value.
  const snapshots = new WeakMap<HTMLTableRowElement, Row>();
  let serial = 0;
  function snapshot(row: HTMLTableRowElement): Row {
    const existing = snapshots.get(row);
    if (existing) return existing;
    const data = {
      key: String(serial++), cells: Array.from(row.cells),
      rich: Array.from(row.cells, cell => Boolean(cell.childElementCount || cell.className)),
      values: Array.from(row.cells, cell => cell.textContent || ""),
    };
    snapshots.set(row, data);
    return data;
  }
  function update() {
    const rows = Array.from(body.rows, snapshot);
    // Retain the bundle's loading, empty and error rows (often colspan).
    const valid = rows.length > 0 && rows.every(row => row.cells.length === labels.length &&
      row.cells.every(cell => cell.colSpan === 1 && cell.rowSpan === 1));
    table.hidden = valid;
    mount.hidden = !valid;
    root.render(valid ? <DataGrid rows={rows} columns={columns} rowKey={row => row.key}
      ariaLabel={table.getAttribute("aria-label") || labels.filter(Boolean).join(", ")} /> : null);
  }
  const observer = new MutationObserver(update);
  observer.observe(body, { childList: true });
  update();
  return () => {
    observer.disconnect();
    root.unmount();
    mount.remove();
    table.hidden = false;
  };
}

function Search({ source }: { source: HTMLInputElement }) {
  const [value, setValue] = useState(source.value);
  return <StudioSearchInput value={value} placeholder={source.placeholder}
    aria-label={source.getAttribute("aria-label") || source.placeholder}
    clearable={Boolean(source.dataset.studioSearch)} clearLabel={source.dataset.studioSearch}
    onChange={event => {
      source.value = event.target.value;
      setValue(source.value);
      source.dispatchEvent(new Event("input", { bubbles: true }));
    }} />;
}

document.querySelectorAll<HTMLTableElement>("table[data-studio-grid]").forEach(attachGrid);
document.querySelectorAll<HTMLElement>("[data-studio-list]").forEach(list => {
  let current: HTMLTableElement | null = null;
  let detach: (() => void) | undefined;
  function refresh() {
    const next = list.querySelector<HTMLTableElement>(":scope > table");
    if (next === current) return;
    detach?.();
    current = next;
    detach = next ? attachGrid(next) : undefined;
  }
  new MutationObserver(refresh).observe(list, { childList: true });
  refresh();
});
document.querySelectorAll<HTMLInputElement>("input[type=search][data-studio-search]").forEach(source => {
  const mount = document.createElement("span");
  source.after(mount);
  source.hidden = true;
  createRoot(mount).render(<Search source={source} />);
});
document.querySelectorAll<HTMLButtonElement>("button[type=submit][data-studio-submit]").forEach(source => {
  const mount = document.createElement("span");
  source.replaceWith(mount);
  createRoot(mount).render(<StudioButton type="submit" className={source.className}>
    {source.textContent}
  </StudioButton>);
});

// Forms can add rows with selects of their own while the page is open.
const enhancedSelects = new WeakSet<HTMLSelectElement>();
function enhanceSelects(root: Document | Element) {
  root.querySelectorAll<HTMLSelectElement>("select[data-studio-select]:not([multiple])").forEach(source => {
    if (enhancedSelects.has(source)) return;
    enhancedSelects.add(source);
    enhanceSelect(source, source.dataset.studioSelect || controlLabel(source));
  });
}
enhanceSelects(document);
new MutationObserver(changes => {
  for (const { addedNodes } of changes) {
    for (const node of addedNodes) {
      if (node instanceof Element && node.parentElement) enhanceSelects(node.parentElement);
    }
  }
}).observe(document.body, { childList: true, subtree: true });
// The older name for filters, which are never required.
document.querySelectorAll<HTMLSelectElement>("select[data-studio-filter]:not([required]):not([multiple])")
  .forEach(source => enhanceSelect(source, source.dataset.studioFilter ?? ""));

const fileInputs = document.querySelectorAll<HTMLInputElement>("input[type=file][data-studio-file]:not([multiple])");
fileInputs.forEach(enhanceFileInput);
if (fileInputs.length > 0) keepPageOnFileDrop();

// The language switcher of the object editor for bundles with localized
// texts. Option values are language codes, labels the language names.
document.querySelectorAll<HTMLSelectElement>("select[data-studio-language]").forEach(source => {
  const mount = document.createElement("span");
  source.after(mount);
  source.hidden = true;
  const root = createRoot(mount);
  function refresh() {
    root.render(<LanguagePicker
      compact
      ariaLabel={source.dataset.studioLanguage}
      searchPlaceholder={source.dataset.search}
      emptyLabel={source.dataset.empty}
      value={source.value}
      languages={Array.from(source.options, option => ({
        code: option.value, name: option.label, is_default: false, active: true, fallbacks: [], is_mandatory: false,
      }))}
      presets={[]}
      disabled={source.disabled}
      onChange={value => {
        if (source.disabled || value === source.value) return;
        source.value = value;
        source.dispatchEvent(new Event("change", { bubbles: true }));
      }}
    />);
  }
  source.addEventListener("change", refresh);
  new MutationObserver(refresh).observe(source, { childList: true, attributes: true, attributeFilter: ["disabled"] });
  refresh();
});

// Reference field for one element. The input keeps the ID as its value, with
// data-path the path, which can also be typed. The placeholder can hold the ID
// that applies while the input is empty.
const PICK_TIMEOUT = 60 * 60 * 1000;
const REFERENCE_KINDS: ElementSelectorKind[] = ["document", "asset", "object"];
const isID = (value: string) => /^[1-9]\d*$/.test(value);

function Reference({ source, kind }: { source: HTMLInputElement; kind: ElementSelectorKind }) {
  const t = useT();
  const [state, setState] = useState({ value: source.value, placeholder: source.placeholder });
  const [inheritedPath, setInheritedPath] = useState("");
  const keepsPath = source.hasAttribute("data-path");
  const inherited = !keepsPath && isID(state.placeholder);
  useEffect(() => {
    const refresh = () => setState({ value: source.value, placeholder: source.placeholder });
    source.addEventListener("change", refresh);
    refresh();
    return () => source.removeEventListener("change", refresh);
  }, [source]);
  useEffect(() => {
    let active = true;
    setInheritedPath("");
    if (inherited) {
      resolveReference({ type: kind, id: Number(state.placeholder) })
        .then(path => { if (active) setInheritedPath(path); })
        .catch(() => { if (active) setInheritedPath(`#${state.placeholder}`); });
    }
    return () => { active = false; };
  }, [kind, inherited, state.placeholder]);
  // A path from before the reference stays editable until it is cleared.
  const oldPath = !keepsPath && state.value !== "" && !isID(state.value);
  useLayoutEffect(() => { source.hidden = !oldPath; }, [source, oldPath]);
  return <ReferenceInput
    fixedKind={kind} multiple={false} editablePath={keepsPath}
    types={source.dataset.types?.split(",")}
    ariaLabel={source.getAttribute("aria-label") ?? undefined}
    emptyLabel={inherited ? inheritedPath : state.placeholder || t("selector.drag_hint")}
    maxLength={source.maxLength > 0 ? source.maxLength : undefined}
    disabled={source.disabled}
    value={oldPath ? "" : state.value}
    onChange={value => {
      source.value = value;
      source.dispatchEvent(new Event("input", { bubbles: true }));
      source.dispatchEvent(new Event("change", { bubbles: true }));
    }}
    pickElement={async (kinds, types) => {
      const picked = await callPluginApi<PickedElement | null>("select", { kinds, types: types && { [kind]: types } }, PICK_TIMEOUT);
      return picked && { type: kind, id: Number(picked.id) };
    }}
  />;
}

const showToast = (message: string, kind: string) => callPluginApi("toast", { message, kind });
const notice = document.getElementById("notice");
if (notice?.classList.contains("plugin-notice")) forwardNotice(notice, showToast);

const references = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-studio-reference]"))
  .flatMap(source => {
    const kind = REFERENCE_KINDS.find(name => name === source.dataset.studioReference);
    return kind ? [{ source, kind }] : [];
  });
if (references.length > 0 || fileInputs.length > 0) void loadStudioTranslations(document.documentElement.lang);
if (references.length > 0) {
  bindDragFeedback(document);
  // The frame has no toasts of its own.
  useToastStore.subscribe((state, before) => {
    const toast = state.toasts[state.toasts.length - 1];
    if (toast && state.toasts.length > before.toasts.length) {
      showToast(toast.message, toast.kind).catch(() => {});
    }
  });
}
references.forEach(({ source, kind }) => {
  const mount = document.createElement("div");
  // A long path must not widen a grid or flex layout.
  mount.style.minWidth = "0";
  source.after(mount);
  createRoot(mount).render(<Reference source={source} kind={kind} />);
});
