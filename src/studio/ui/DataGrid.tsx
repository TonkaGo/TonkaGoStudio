// DataGrid: the one editable table of the studio. Cells are edited in
// place — double-click, Enter or F2 opens the cell editor, typing on a
// focused text cell starts editing with that key, Escape cancels,
// Enter/Tab commit (and move on). Checkboxes toggle with one click or
// Space. Every commit is handed to onCellCommit right away (save per
// cell): while the promise runs the cell is marked as pending, a
// rejected promise rolls the cell back and shows the error. Arrow
// keys move a roving focus between cells; headers sort client-side
// and can be resized (widths persist per storageKey).
import { isElementDrag, showDrop } from "./dragDrop";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import { useAuthStore } from "../auth/authStore";
import { useT } from "../i18n";
import { messageOf } from "../shared/messages";
import { Icon } from "./Icon";
import { pushErrorToast } from "./toastStore";

export type GridCellType = "text" | "number" | "select" | "checkbox" | "date" | "textarea";

export interface GridSelectOption {
  value: string;
  label: string;
}

export interface GridEditorProps<R = unknown> {
  /** The row being edited. */
  row: R;
  value: unknown;
  commit: (value: unknown) => void;
  cancel: () => void;
}

export interface GridColumn<R> {
  key: string;
  header: ReactNode;
  /** Name in the column chooser when the header is not plain text. */
  label?: string;
  /** Off until the user picks the column (column chooser). */
  hidden?: boolean;
  /** Always shown; the chooser cannot hide it. */
  required?: boolean;
  /** Initial width in px (the user can resize). */
  width?: number;
  type?: GridCellType;
  editable?: boolean | ((row: R) => boolean);
  options?: GridSelectOption[];
  /** Raw cell value; defaults to row[key]. */
  value?: (row: R) => unknown;
  /** Display override (editing still uses the raw value). */
  render?: (row: R, value: unknown) => ReactNode;
  sortable?: boolean;
  sortValue?: (row: R) => string | number;
  align?: "start" | "center" | "end";
  placeholder?: string;
  /** Monospace display (paths, keys). */
  mono?: boolean;
  /** Custom in-cell editor (e.g. a link target field). */
  editor?: (props: GridEditorProps<R>) => ReactNode;
  /**
   * Cell as drop target for dragged elements (tree items): `accepts`
   * decides from the drag types whether this row takes the drop; the
   * cell highlights while a fitting drag is over it.
   */
  drop?: {
    accepts: (row: R, types: readonly string[]) => boolean;
    onDrop: (row: R, data: DataTransfer) => void | Promise<void>;
  };
}

export interface DataGridProps<R> {
  rows: R[];
  /** Slice local rows after sorting. Server-paged grids omit this. */
  clientPage?: { page: number; size: number };
  columns: GridColumn<R>[];
  rowKey: (row: R) => string;
  ariaLabel: string;
  /** Save one cell; resolve when stored, reject to roll the cell back. */
  onCellCommit?: (row: R, key: string, value: unknown) => void | Promise<void>;
  rowActions?: (row: R) => ReactNode;
  rowClassName?: (row: R) => string | undefined;
  selection?: { selected: Set<string>; onChange: (next: Set<string>) => void };
  empty?: ReactNode;
  loading?: boolean;
  /** Double-click / Enter on a read-only cell opens the row (element grids). */
  onRowOpen?: (row: R) => void;
  /** Read-only folder lists use single-click navigation. */
  openOnClick?: boolean;
  /** Right-click on a row (element grids show their context menu). */
  onRowContextMenu?: (row: R, event: ReactMouseEvent) => void;
  /** Persists column widths in localStorage under this key. */
  storageKey?: string;
  /** Server-side sorting: controlled sort state; rows are shown as given. */
  sort?: SortState;
  onSortChange?: (next: SortState) => void;
  /** Ask the grid to focus (and optionally edit) a cell, e.g. after "add row". */
  focusRequest?: { rowKey: string; columnKey: string; edit?: boolean; nonce: number } | null;
}

type Pending = { value: unknown; state: "saving" | "error" };
export type SortState = { key: string; dir: "asc" | "desc" } | null;

const cellId = (rowKey: string, columnKey: string) => `${rowKey}\u0000${columnKey}`;

export function rawValue<R>(column: GridColumn<R>, row: R): unknown {
  if (column.value) return column.value(row);
  return (row as Record<string, unknown>)[column.key];
}

function isEditable<R>(column: GridColumn<R>, row: R): boolean {
  if (typeof column.editable === "function") return column.editable(row);
  return column.editable === true;
}

function sameValue(a: unknown, b: unknown) {
  return String(a ?? "") === String(b ?? "");
}

function displayOf<R>(column: GridColumn<R>, row: R, value: unknown): ReactNode {
  if (column.render) return column.render(row, value);
  if (value === null || value === undefined || value === "") return null;
  switch (column.type) {
    case "select":
      return column.options?.find((option) => option.value === String(value))?.label ?? String(value);
    case "date": {
      const date = new Date(String(value).length === 10 ? `${value}T00:00:00` : String(value));
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
    }
    default:
      return String(value);
  }
}

const MIN_COLUMN_WIDTH = 48;
const SELECT_WIDTH = 40;

function loadWidths(storageKey?: string): Record<string, number> {
  if (!storageKey) return {};
  try {
    return JSON.parse(localStorage.getItem(`tonkago.grid.${storageKey}`) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function CellEditor<R>({
  column,
  row,
  initial,
  seed,
  onCommit,
  onCancel,
}: {
  column: GridColumn<R>;
  row: R;
  initial: unknown;
  seed: string | null;
  onCommit: (value: unknown, move?: "down" | "right" | "left") => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<string>(seed ?? String(initial ?? ""));
  const doneRef = useRef(false);
  const finish = (value: unknown, move?: "down" | "right" | "left") => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(value, move);
  };
  const cancel = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancel();
  };
  const toValue = (text: string): unknown => {
    if (column.type === "number") return text.trim() === "" ? null : Number(text);
    return text;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      // Enter commits everywhere; Shift+Enter adds a line break in textareas.
      event.preventDefault();
      finish(toValue(draft), "down");
    } else if (event.key === "Tab") {
      event.preventDefault();
      finish(toValue(draft), event.shiftKey ? "left" : "right");
    }
  };

  if (column.editor) {
    return <>{column.editor({ row, value: initial, commit: (value) => finish(value), cancel })}</>;
  }
  if (column.type === "select") {
    return (
      <select
        className="data-grid-editor"
        autoFocus
        value={draft}
        onChange={(event) => finish(event.target.value)}
        onBlur={cancel}
        onKeyDown={onKeyDown}
      >
        {(column.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    );
  }
  if (column.type === "textarea") {
    return (
      <textarea
        className="data-grid-editor"
        autoFocus
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(toValue(draft))}
        onKeyDown={onKeyDown}
      />
    );
  }
  return (
    <input
      className="data-grid-editor"
      autoFocus
      type={column.type === "number" ? "number" : column.type === "date" ? "date" : "text"}
      step={column.type === "number" ? "any" : undefined}
      value={draft}
      placeholder={column.placeholder}
      onFocus={(event) => {
        if (seed === null) event.currentTarget.select();
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => finish(toValue(draft))}
      onKeyDown={onKeyDown}
    />
  );
}

export function DataGrid<R>({
  rows,
  clientPage,
  columns,
  rowKey,
  ariaLabel,
  onCellCommit,
  rowActions,
  rowClassName,
  selection,
  empty,
  loading,
  onRowOpen,
  openOnClick = false,
  onRowContextMenu,
  storageKey: gridStorageKey,
  focusRequest,
  sort: controlledSort,
  onSortChange,
}: DataGridProps<R>) {
  const t = useT();
  const owner = useAuthStore((state) => state.user?.id);
  const storageKey = gridStorageKey && `${owner}.${gridStorageKey}`;
  const tableRef = useRef<HTMLTableElement>(null);
  const [localSort, setLocalSort] = useState<SortState>(null);
  const serverSorted = onSortChange !== undefined;
  const sort = serverSorted ? controlledSort ?? null : localSort;
  const [active, setActive] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [editing, setEditing] = useState<{ row: number; col: number; seed: string | null } | null>(null);
  const [pending, setPending] = useState<Map<string, Pending>>(new Map());
  const [widths, setWidths] = useState<Record<string, number>>(() => loadWidths(storageKey));
  useEffect(() => setWidths(loadWidths(storageKey)), [storageKey]);
  const drag = useRef<{ key: string; x: number; from: number; widths: Record<string, number> } | null>(null);

  const orderedRows = useMemo(() => {
    if (!sort || serverSorted) return rows;
    const column = columns.find((candidate) => candidate.key === sort.key);
    if (!column) return rows;
    const valueOf = (row: R) => {
      if (column.sortValue) return column.sortValue(row);
      const value = rawValue(column, row);
      if (typeof value === "number") return value;
      if (typeof value === "boolean") return value ? 1 : 0;
      if (column.type === "select") return String(displayOf(column, row, value) ?? "");
      return String(value ?? "");
    };
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = valueOf(a);
      const right = valueOf(b);
      if (typeof left === "number" && typeof right === "number") return (left - right) * factor;
      return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" }) * factor;
    });
  }, [rows, columns, sort, serverSorted]);

  const sortedRows = clientPage
    ? orderedRows.slice((clientPage.page - 1) * clientPage.size, clientPage.page * clientPage.size)
    : orderedRows;

  const focusCell = useCallback((row: number, col: number) => {
    const target = tableRef.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`);
    target?.focus();
  }, []);

  // Keep the roving focus inside the grid when rows/columns shrink.
  useEffect(() => {
    setActive((current) => ({
      row: Math.min(current.row, Math.max(0, sortedRows.length - 1)),
      col: Math.min(current.col, Math.max(0, columns.length - 1)),
    }));
  }, [sortedRows.length, columns.length]);

  useEffect(() => {
    if (!focusRequest) return;
    const rowIndex = sortedRows.findIndex((row) => rowKey(row) === focusRequest.rowKey);
    const colIndex = columns.findIndex((column) => column.key === focusRequest.columnKey);
    if (rowIndex < 0 || colIndex < 0) return;
    setActive({ row: rowIndex, col: colIndex });
    if (focusRequest.edit) {
      setEditing({ row: rowIndex, col: colIndex, seed: null });
    } else {
      requestAnimationFrame(() => focusCell(rowIndex, colIndex));
    }
    // Only react to new requests (nonce), not to row updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  const commit = useCallback(
    async (row: R, column: GridColumn<R>, value: unknown) => {
      if (!onCellCommit) return;
      if (sameValue(value, rawValue(column, row))) return;
      const id = cellId(rowKey(row), column.key);
      setPending((current) => new Map(current).set(id, { value, state: "saving" }));
      try {
        await onCellCommit(row, column.key, value);
        setPending((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      } catch (err) {
        pushErrorToast(messageOf(err));
        setPending((current) => new Map(current).set(id, { value: rawValue(column, row), state: "error" }));
        window.setTimeout(() => {
          setPending((current) => {
            const next = new Map(current);
            if (next.get(id)?.state === "error") next.delete(id);
            return next;
          });
        }, 1600);
      }
    },
    [onCellCommit, rowKey],
  );

  const startEdit = (rowIndex: number, colIndex: number, seed: string | null = null) => {
    const row = sortedRows[rowIndex];
    const column = columns[colIndex];
    if (!row || !column) return false;
    if (!isEditable(column, row) || !onCellCommit) return false;
    if (column.type === "checkbox") {
      void commit(row, column, !rawValue(column, row));
      return true;
    }
    setEditing({ row: rowIndex, col: colIndex, seed });
    return true;
  };

  const move = (rowIndex: number, colIndex: number) => {
    const row = Math.max(0, Math.min(sortedRows.length - 1, rowIndex));
    const col = Math.max(0, Math.min(columns.length - 1, colIndex));
    setActive({ row, col });
    requestAnimationFrame(() => focusCell(row, col));
  };

  const onCellKeyDown = (event: KeyboardEvent<HTMLTableCellElement>, rowIndex: number, colIndex: number) => {
    if (editing) return;
    const column = columns[colIndex];
    const row = sortedRows[rowIndex];
    switch (event.key) {
      case "ArrowDown": event.preventDefault(); move(rowIndex + 1, colIndex); return;
      case "ArrowUp": event.preventDefault(); move(rowIndex - 1, colIndex); return;
      case "ArrowRight": event.preventDefault(); move(rowIndex, colIndex + 1); return;
      case "ArrowLeft": event.preventDefault(); move(rowIndex, colIndex - 1); return;
      case "Home": event.preventDefault(); move(event.ctrlKey ? 0 : rowIndex, 0); return;
      case "End": event.preventDefault(); move(event.ctrlKey ? sortedRows.length - 1 : rowIndex, columns.length - 1); return;
      case "PageDown": event.preventDefault(); move(rowIndex + 10, colIndex); return;
      case "PageUp": event.preventDefault(); move(rowIndex - 10, colIndex); return;
      case "Enter":
      case "F2":
        event.preventDefault();
        if (!startEdit(rowIndex, colIndex) && event.key === "Enter" && row && onRowOpen) onRowOpen(row);
        return;
      case " ":
        if (column?.type === "checkbox") {
          event.preventDefault();
          startEdit(rowIndex, colIndex);
        }
        return;
      case "Delete":
      case "Backspace":
        if (row && column && isEditable(column, row) && (column.type ?? "text") === "text") {
          event.preventDefault();
          startEdit(rowIndex, colIndex, "");
        }
        return;
      default:
        if (
          event.key.length === 1 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          row &&
          column &&
          (column.type === undefined || column.type === "text" || column.type === "number" || column.type === "textarea") &&
          !column.editor &&
          isEditable(column, row)
        ) {
          event.preventDefault();
          startEdit(rowIndex, colIndex, event.key);
        }
    }
  };

  const toggleSort = (column: GridColumn<R>) => {
    if (column.sortable === false) return;
    const next = (current: SortState): SortState => {
      if (!current || current.key !== column.key) return { key: column.key, dir: "asc" };
      if (current.dir === "asc") return { key: column.key, dir: "desc" };
      return null;
    };
    if (onSortChange) onSortChange(next(sort));
    else setLocalSort(next);
  };

  const widthOf = (column: GridColumn<R>) => widths[column.key] ?? column.width;
  // Untouched grids stretch their columns over the full width. After a
  // resize every column keeps exactly its width and an empty last column
  // takes the spare room; otherwise the browser would spread it over all
  // columns again with each step of the drag.
  const sized = columns.some((column) => widths[column.key] !== undefined) && columns.every((column) => widthOf(column) !== undefined);

  const startResize = (event: ReactPointerEvent<HTMLSpanElement>, column: GridColumn<R>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    // Start from the widths on screen, so nothing moves at the first step.
    const next = { ...widths };
    const headers = [...(tableRef.current?.querySelectorAll<HTMLElement>("th[data-column]") ?? [])];
    for (const header of headers) next[header.dataset.column!] = header.getBoundingClientRect().width;
    // A stretched checkbox column returns to its own width; the first
    // column takes the difference.
    const select = selection && tableRef.current?.querySelector("th.data-grid-select");
    if (select && columns[0]) next[columns[0].key] += select.getBoundingClientRect().width - SELECT_WIDTH;
    setWidths(next);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { key: column.key, x: event.clientX, from: next[column.key], widths: next };
  };
  // Only the column element follows the pointer; the rows render once at the end.
  const moveResize = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const current = drag.current;
    if (!current) return;
    const width = Math.max(MIN_COLUMN_WIDTH, current.from + event.clientX - current.x);
    current.widths = { ...current.widths, [current.key]: width };
    const col = tableRef.current?.querySelector<HTMLElement>(`col[data-column="${CSS.escape(current.key)}"]`);
    if (col) col.style.width = `${width}px`;
  };
  const endResize = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setWidths(current.widths);
    if (storageKey) localStorage.setItem(`tonkago.grid.${storageKey}`, JSON.stringify({ ...loadWidths(storageKey), ...current.widths }));
  };

  const selectedKeys = selection?.selected;
  const allSelected = !!selectedKeys && sortedRows.length > 0 && sortedRows.every((row) => selectedKeys.has(rowKey(row)));
  const toggleAll = () => {
    if (!selection) return;
    selection.onChange(allSelected ? new Set() : new Set(sortedRows.map(rowKey)));
  };
  const toggleRow = (key: string) => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(key)) next.delete(key); else next.add(key);
    selection.onChange(next);
  };

  return (
    <div className="data-grid-wrap">
      <table ref={tableRef} className={`data-grid${sized ? " is-sized" : ""}`} role="grid" aria-label={ariaLabel} aria-rowcount={sortedRows.length}>
        <colgroup>
          {selection && <col style={{ width: SELECT_WIDTH }} />}
          {columns.map((column) => (
            <col key={column.key} data-column={column.key} style={widthOf(column) ? { width: widthOf(column) } : undefined} />
          ))}
          {sized && <col />}
          {rowActions && <col style={{ width: 96 }} />}
        </colgroup>
        <thead>
          <tr>
            {selection && (
              <th className="data-grid-select">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t("common.select_all")} />
              </th>
            )}
            {columns.map((column) => {
              const sorted = sort?.key === column.key ? sort.dir : null;
              return (
                <th
                  key={column.key}
                  scope="col"
                  data-column={column.key}
                  className={`data-grid-th${column.align ? ` align-${column.align}` : ""}${column.sortable === false ? "" : " is-sortable"}`}
                  aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                  onClick={() => toggleSort(column)}
                >
                  <span className="data-grid-th-label">{column.header}</span>
                  {sorted && <Icon name={sorted === "asc" ? "arrow_upward" : "arrow_downward"} className="data-grid-sort" aria-hidden />}
                  <span className="data-grid-resizer" aria-hidden="true" onPointerDown={(event) => startResize(event, column)} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize} onClick={(event) => event.stopPropagation()} />
                </th>
              );
            })}
            {sized && <th className="data-grid-filler" aria-hidden="true" />}
            {rowActions && <th className="data-grid-actions-th" aria-label={t("common.actions")} />}
          </tr>
        </thead>
        <tbody>
          {loading && sortedRows.length === 0 &&
            Array.from({ length: 4 }, (_, index) => (
              <tr key={`skeleton-${index}`} className="data-grid-skeleton-row">
                {selection && <td />}
                {columns.map((column) => (
                  <td key={column.key}><span className="studio-skeleton" /></td>
                ))}
                {sized && <td className="data-grid-filler" aria-hidden="true" />}
                {rowActions && <td />}
              </tr>
            ))}
          {!loading && sortedRows.length === 0 && (
            <tr>
              <td className="data-grid-empty" colSpan={columns.length + (selection ? 1 : 0) + (sized ? 1 : 0) + (rowActions ? 1 : 0)}>
                {empty ?? (
                  <div className="studio-empty">
                    <Icon name="table_rows" aria-hidden />
                    <p>{t("common.no_entries")}</p>
                  </div>
                )}
              </td>
            </tr>
          )}
          {sortedRows.map((row, rowIndex) => {
            const key = rowKey(row);
            const isSelected = selectedKeys?.has(key) ?? false;
            return (
              <tr key={key} className={`${rowClassName?.(row) ?? ""}${isSelected ? " is-selected" : ""}`} aria-selected={selection ? isSelected : undefined}
                onContextMenu={onRowContextMenu ? (event) => {
                  event.preventDefault();
                  onRowContextMenu(row, event);
                } : undefined}
              >
                {selection && (
                  <td className="data-grid-select">
                    <input type="checkbox" checked={isSelected} onChange={() => toggleRow(key)} aria-label={t("common.select_row")} />
                  </td>
                )}
                {columns.map((column, colIndex) => {
                  const id = cellId(key, column.key);
                  const pendingState = pending.get(id);
                  const value = pendingState ? pendingState.value : rawValue(column, row);
                  const editable = !!onCellCommit && isEditable(column, row);
                  const isActive = active.row === rowIndex && active.col === colIndex;
                  const isEditing = editing?.row === rowIndex && editing.col === colIndex;
                  const classes = [
                    "data-grid-cell",
                    column.align ? `align-${column.align}` : "",
                    column.mono ? "is-mono" : "",
                    editable ? "is-editable" : "",
                    isEditing ? "is-editing" : "",
                    pendingState?.state === "saving" ? "is-saving" : "",
                    pendingState?.state === "error" ? "is-error" : "",
                    column.type === "checkbox" ? "is-checkbox" : "",
                  ].filter(Boolean).join(" ");
                  return (
                    <td
                      key={column.key}
                      className={classes}
                      data-cell={`${rowIndex}:${colIndex}`}
                      role="gridcell"
                      aria-readonly={!editable}
                      tabIndex={isActive ? 0 : -1}
                      onFocus={() => setActive({ row: rowIndex, col: colIndex })}
                      onClick={(event) => {
                        setActive({ row: rowIndex, col: colIndex });
                        if (openOnClick && !editable && event.detail === 1) onRowOpen?.(row);
                        // Checkboxes and selects edit with a single click.
                        if (editable && column.type === "checkbox" && (event.target as HTMLElement).tagName !== "INPUT") {
                          startEdit(rowIndex, colIndex);
                        }
                      }}
                      onDoubleClick={() => {
                        if (!openOnClick && !startEdit(rowIndex, colIndex) && onRowOpen) onRowOpen(row);
                      }}
                      onKeyDown={(event) => onCellKeyDown(event, rowIndex, colIndex)}
                      onDragOver={column.drop ? (event) => {
                        const allowed = column.drop!.accepts(row, event.dataTransfer.types);
                        if (allowed || isElementDrag(event.dataTransfer.types)) {
                          showDrop(event, allowed ? "into" : "invalid");
                        }
                      } : undefined}
                      onDrop={column.drop ? (event) => {
                        if (!column.drop!.accepts(row, event.dataTransfer.types)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        void column.drop!.onDrop(row, event.dataTransfer);
                      } : undefined}
                    >
                      {isEditing ? (
                        <CellEditor
                          column={column}
                          row={row}
                          initial={rawValue(column, row)}
                          seed={editing.seed}
                          onCommit={(next, direction) => {
                            setEditing(null);
                            void commit(row, column, next);
                            if (direction === "down") move(rowIndex + 1, colIndex);
                            else if (direction === "right") move(rowIndex, colIndex + 1);
                            else if (direction === "left") move(rowIndex, colIndex - 1);
                            else requestAnimationFrame(() => focusCell(rowIndex, colIndex));
                          }}
                          onCancel={() => {
                            setEditing(null);
                            requestAnimationFrame(() => focusCell(rowIndex, colIndex));
                          }}
                        />
                      ) : column.type === "checkbox" ? (
                        <input
                          type="checkbox"
                          tabIndex={-1}
                          checked={!!value}
                          disabled={!editable}
                          aria-label={typeof column.header === "string" ? column.header : column.key}
                          onChange={() => startEdit(rowIndex, colIndex)}
                        />
                      ) : (
                        <span className="data-grid-value">
                          {displayOf(column, row, value) ?? (editable && column.placeholder ? <span className="data-grid-placeholder">{column.placeholder}</span> : null)}
                        </span>
                      )}
                    </td>
                  );
                })}
                {sized && <td className="data-grid-filler" aria-hidden="true" />}
                {rowActions && <td className="data-grid-actions">{rowActions(row)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
