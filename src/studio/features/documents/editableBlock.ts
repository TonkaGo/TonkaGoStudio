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

export function attachBlockEditor(doc: Document, marker: HTMLElement, name: string, initial: string[],
  makeID: () => string, inject: (field: HTMLElement) => void,
  save: (items: string[], removed: string[]) => void) {
  let ids = initial;
  const min = Number(marker.dataset.tonkagoBlockMin ?? 0);
  const max = Number(marker.dataset.tonkagoBlockMax ?? Infinity);
  const template = doc.querySelector<HTMLTemplateElement>(`template[data-tonkago-block-template="${CSS.escape(name)}"]`);
  const rows = new Map<string, HTMLElement>();
  const buttons = new Map<string, Record<"up" | "down" | "remove" | "insert", HTMLButtonElement>>();
  const status = doc.createElement("small");
  status.className = "tonkago-block-error";
  status.setAttribute("role", "status");
  const toolbar = doc.createElement("span");
  toolbar.className = "tonkago-toolbar";
  const add = toolbarButton(doc, "add", t("editor.block_add"), () => insertAt(0));
  add.append(doc.createTextNode(" " + t("editor.block")));
  toolbar.append(add);
  const label = marker.querySelector(":scope > .tonkago-editable-label");
  marker.replaceChildren(toolbar, status);
  if (label) marker.append(label);

  function sync() {
    const limits = blockLimits(ids.length, min, max);
    add.disabled = !limits.add;
    status.textContent = limits.valid ? "" : t("editor.block_bounds", { name, min, max: Number.isFinite(max) ? max : "∞" });
    marker.dataset.tonkagoBlockError = status.textContent;
    ids.forEach((id, i) => {
      const controls = buttons.get(id);
      if (!controls) return;
      controls.up.disabled = i === 0;
      controls.down.disabled = i === ids.length - 1;
      controls.remove.disabled = !limits.remove;
      controls.insert.disabled = !limits.add;
    });
  }

  function update(next: string[], removed: string[] = []) {
    ids = next;
    marker.dataset.tonkagoData = JSON.stringify({ items: ids });
    sync();
    save(ids, removed);
  }

  function insertAt(index: number) {
    if (!blockLimits(ids.length, min, max).add) return;
    let id = makeID();
    while (ids.includes(id)) id = makeID();
    const blank = template?.content.firstElementChild;
    if (template && blank) {
      const row = doc.importNode(blank, true) as HTMLElement;
      row.dataset.tonkagoBlockItem = id;
      (rows.get(ids[index]) ?? template).before(row);
      bind(row, id);
      row.querySelectorAll<HTMLElement>("[data-tonkago-editable]").forEach(field => {
        field.dataset.tonkagoEditable = field.dataset.tonkagoEditable!.replaceAll("@block@", id);
        field.dataset.tonkagoInjected = "1";
        inject(field);
      });
    }
    update([...ids.slice(0, index), id, ...ids.slice(index)]);
  }

  let dragging: string | undefined;
  const clear = (row: HTMLElement) => row.classList.remove("tonkago-block-before", "tonkago-block-after");
  function bind(row: HTMLElement, id: string) {
    rows.set(id, row);
    const bar = doc.createElement("div");
    bar.className = "tonkago-brick-controls tonkago-toolbar";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", name);
    const handle = doc.createElement("span");
    handle.className = "tonkago-brick-name tonkago-block-handle";
    handle.append(editorIcon(doc, "drag"), doc.createTextNode(t("editor.block")));
    handle.draggable = true;
    handle.addEventListener("dragstart", event => {
      event.stopPropagation();
      dragging = id;
      event.dataTransfer?.setData("text/tonkago-block-id", id);
    });
    handle.addEventListener("dragend", () => {
      dragging = undefined;
      rows.forEach(clear);
    });
    const below = (event: DragEvent) => {
      const rect = row.getBoundingClientRect();
      return event.clientY >= rect.top + rect.height / 2;
    };
    row.addEventListener("dragover", event => {
      if (!dragging || dragging === id) return;
      event.preventDefault();
      event.stopPropagation();
      const after = below(event);
      row.classList.toggle("tonkago-block-after", after);
      row.classList.toggle("tonkago-block-before", !after);
    }, true);
    row.addEventListener("dragleave", event => {
      if (!row.contains(event.relatedTarget as Node | null)) clear(row);
    });
    row.addEventListener("drop", event => {
      if (!dragging || dragging === id) return;
      event.preventDefault();
      event.stopPropagation();
      const source = dragging;
      dragging = undefined;
      rows.forEach(clear);
      const next = ids.filter(value => value !== source);
      const after = below(event);
      next.splice(next.indexOf(id) + Number(after), 0, source);
      const moved = rows.get(source)!;
      if (after) row.after(moved);
      else row.before(moved);
      update(next);
    }, true);
    const move = (offset: -1 | 1) => {
      const other = rows.get(ids[ids.indexOf(id) + offset]);
      if (!other) return;
      if (offset < 0) other.before(row);
      else other.after(row);
      update(moveBlockItem(ids, id, offset));
    };
    const controls = {
      insert: toolbarButton(doc, "add", t("editor.block_after"), () => insertAt(ids.indexOf(id) + 1)),
      up: toolbarButton(doc, "move-up", t("common.move_up"), () => move(-1)),
      down: toolbarButton(doc, "move-down", t("common.move_down"), () => move(1)),
      remove: toolbarButton(doc, "close", t("common.remove"), () => {
        const fields = Array.from(row.querySelectorAll<HTMLElement>("[data-tonkago-editable]:not([data-tonkago-fixed-snippet])"), field => field.dataset.tonkagoEditable ?? "");
        row.remove();
        rows.delete(id);
        buttons.delete(id);
        update(ids.filter(value => value !== id), fields.filter(Boolean));
      }),
    };
    buttons.set(id, controls);
    bar.append(handle, controls.insert, controls.up, controls.down, controls.remove);
    row.prepend(bar);
  }

  doc.querySelectorAll<HTMLElement>(`[data-tonkago-block-parent="${CSS.escape(name)}"][data-tonkago-block-item]`).forEach(row => {
    bind(row, row.dataset.tonkagoBlockItem!);
  });
  sync();
}
