import { editorIcon, toolbarButton } from "./editorChrome";
import { t } from "../../i18n";
const blockItemIDPattern = /^[A-Za-z0-9_-]{1,64}$/;

export function parseBlockItemIDs(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== "object" || parsed === null || Array.isArray(parsed)
    || Object.keys(parsed).length !== 1
    || !("items" in parsed) || !Array.isArray(parsed.items)
    || !parsed.items.every((id) => typeof id === "string" && blockItemIDPattern.test(id))
    || new Set(parsed.items).size !== parsed.items.length
  ) {
    throw new Error(t("documents.invalid_blocks"));
  }
  return parsed.items;
}

export function moveBlockItem(ids: string[], id: string, offset: -1 | 1): string[] {
  const index = ids.indexOf(id);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const result = [...ids];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

export function blockLimits(count: number, min = 0, max = Infinity) {
  return {
    add: count < max,
    remove: count > min,
    valid: count >= min && count <= max,
  };
}

interface BlockEditorOptions {
  makeID: () => string;
  /** Attaches the field widgets of a new item. */
  inject: (field: HTMLElement) => void;
  /** Stores the order; removed lists the fields of a deleted item. */
  save: (items: string[], removed: string[]) => void;
}

interface BlockRow {
  element: HTMLElement;
  insert: HTMLButtonElement;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
  remove: HTMLButtonElement;
}

/** Binds the toolbar of one block and the controls of its server-rendered items. */
export function attachBlockEditor(doc: Document, marker: HTMLElement, name: string, initial: string[], options: BlockEditorOptions) {
  const min = Number(marker.dataset.tonkagoBlockMin ?? 0);
  const max = Number(marker.dataset.tonkagoBlockMax ?? Infinity);
  const label = marker.dataset.tonkagoBlockLabel;
  const itemLabel = label ?? t("editor.block");
  const template = doc.querySelector<HTMLTemplateElement>(`template[data-tonkago-block-template="${CSS.escape(name)}"]`);
  const rows = new Map<string, BlockRow>();
  let ids = initial;

  const status = doc.createElement("small");
  status.className = "tonkago-block-error";
  status.setAttribute("role", "status");
  const toolbar = doc.createElement("span");
  toolbar.className = "tonkago-toolbar";
  const add = toolbarButton(doc, "add", t("editor.block_add"), () => insertAt(0));
  add.append(doc.createTextNode(" " + itemLabel));
  toolbar.append(add);
  const nameChip = marker.querySelector(":scope > .tonkago-editable-label");
  marker.replaceChildren(toolbar, status);
  if (nameChip) marker.append(nameChip);

  const enableDrag = blockSorter(doc, (source, target, after) => {
    const next = ids.filter((id) => id !== source);
    next.splice(next.indexOf(target) + Number(after), 0, source);
    const moved = rows.get(source)!.element;
    const anchor = rows.get(target)!.element;
    if (after) anchor.after(moved);
    else anchor.before(moved);
    update(next);
  });

  function sync() {
    const limits = blockLimits(ids.length, min, max);
    add.disabled = !limits.add;
    status.textContent = limits.valid
      ? ""
      : t("editor.block_bounds", { name: label ?? name, min, max: Number.isFinite(max) ? max : "∞" });
    marker.dataset.tonkagoBlockError = status.textContent;
    ids.forEach((id, index) => {
      const row = rows.get(id);
      if (!row) return;
      row.up.disabled = index === 0;
      row.down.disabled = index === ids.length - 1;
      row.remove.disabled = !limits.remove;
      row.insert.disabled = !limits.add;
    });
  }

  function update(next: string[], removed: string[] = []) {
    ids = next;
    marker.dataset.tonkagoData = JSON.stringify({ items: ids });
    sync();
    options.save(ids, removed);
  }

  function insertAt(index: number) {
    if (!blockLimits(ids.length, min, max).add) return;
    let id = options.makeID();
    while (ids.includes(id)) id = options.makeID();
    const element = template && blankItem(doc, template, id);
    if (element) {
      (rows.get(ids[index])?.element ?? template).before(element);
      bind(element, id);
    }
    update([...ids.slice(0, index), id, ...ids.slice(index)]);
    element?.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach((field) => {
      field.dataset.tonkagoInjected = "1";
      options.inject(field);
    });
  }

  // Moving or removing the element drops the keyboard focus, so both
  // hand it to the nearest control that is still usable.
  function move(id: string, offset: -1 | 1) {
    const row = rows.get(id);
    const other = rows.get(ids[ids.indexOf(id) + offset]);
    if (!row || !other) return;
    if (offset < 0) other.element.before(row.element);
    else other.element.after(row.element);
    update(moveBlockItem(ids, id, offset));
    const [used, opposite] = offset < 0 ? [row.up, row.down] : [row.down, row.up];
    (used.disabled ? opposite : used).focus();
  }

  function remove(id: string) {
    const element = rows.get(id)?.element;
    if (!element) return;
    const index = ids.indexOf(id);
    const fields = Array.from(element.querySelectorAll<HTMLElement>("[data-tonkago-editable]:not([data-tonkago-fixed-snippet])"), (field) => field.dataset.tonkagoEditable ?? "");
    element.remove();
    rows.delete(id);
    update(ids.filter((value) => value !== id), fields.filter(Boolean));
    const neighbour = rows.get(ids[index] ?? ids[index - 1]);
    const target = [neighbour?.remove, neighbour?.insert, add].find((button) => button && !button.disabled);
    target?.focus();
  }

  function bind(element: HTMLElement, id: string) {
    const bar = doc.createElement("div");
    bar.className = "tonkago-brick-controls tonkago-toolbar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", itemLabel);
    const handle = doc.createElement("span");
    handle.className = "tonkago-brick-name tonkago-block-handle";
    handle.append(editorIcon(doc, "drag"), doc.createTextNode(itemLabel));
    enableDrag(element, handle, id);
    const row: BlockRow = {
      element,
      insert: toolbarButton(doc, "add", t("editor.block_after"), () => insertAt(ids.indexOf(id) + 1)),
      up: toolbarButton(doc, "move-up", t("common.move_up"), () => move(id, -1)),
      down: toolbarButton(doc, "move-down", t("common.move_down"), () => move(id, 1)),
      remove: toolbarButton(doc, "close", t("common.remove"), () => remove(id)),
    };
    rows.set(id, row);
    bar.append(handle, row.insert, row.up, row.down, row.remove);
    element.prepend(bar);
  }

  doc.querySelectorAll<HTMLElement>(`[data-tonkago-block-parent="${CSS.escape(name)}"][data-tonkago-block-item]`).forEach((element) => {
    bind(element, element.dataset.tonkagoBlockItem!);
  });
  sync();
}

/** Copies the blank item and puts the new ID in place of its placeholder, also inside nested blocks. */
function blankItem(doc: Document, template: HTMLTemplateElement, id: string): HTMLElement | null {
  const placeholder = template.content.querySelector<HTMLElement>("[data-tonkago-block-item]")?.dataset.tonkagoBlockItem;
  if (!placeholder) return null;
  const copy = doc.createElement("template");
  copy.innerHTML = template.innerHTML.replaceAll(placeholder, id);
  return doc.importNode(copy.content, true).querySelector<HTMLElement>("[data-tonkago-block-item]");
}

/** Lets the items of one block be dragged by their handle; items of other blocks are ignored. */
function blockSorter(doc: Document, drop: (source: string, target: string, after: boolean) => void) {
  const markers = ["tonkago-block-before", "tonkago-block-after"];
  let dragging: string | undefined;
  const clear = () => doc.querySelectorAll("." + markers.join(", .")).forEach((element) => element.classList.remove(...markers));

  return (element: HTMLElement, handle: HTMLElement, id: string) => {
    const isTarget = () => dragging !== undefined && dragging !== id;
    const lowerHalf = (event: DragEvent) => {
      const rect = element.getBoundingClientRect();
      return event.clientY >= rect.top + rect.height / 2;
    };
    handle.draggable = true;
    handle.addEventListener("dragstart", (event) => {
      event.stopPropagation();
      dragging = id;
      event.dataTransfer?.setData("text/tonkago-block-id", id);
    });
    handle.addEventListener("dragend", () => {
      dragging = undefined;
      clear();
    });
    element.addEventListener("dragover", (event) => {
      if (!isTarget()) return;
      event.preventDefault();
      event.stopPropagation();
      clear();
      element.classList.add(markers[Number(lowerHalf(event))]);
    }, true);
    element.addEventListener("dragleave", (event) => {
      if (!element.contains(event.relatedTarget as Node | null)) element.classList.remove(...markers);
    });
    element.addEventListener("drop", (event) => {
      if (!isTarget()) return;
      event.preventDefault();
      event.stopPropagation();
      const source = dragging!;
      dragging = undefined;
      clear();
      drop(source, id, lowerHalf(event));
    }, true);
  };
}
