import { t } from "../../i18n";
import { getDocument } from "../../../api/documents";
import { getAsset } from "../../../api/assets";
import { getObject } from "../../../api/endpoints";
import type { ElementSelectorKind } from "../../ui/ElementSelector";

export interface RelationTarget {
  type: ElementSelectorKind;
  id: number;
}

const KIND_ICONS: Record<string, string> = {
  document: "description",
  asset: "image",
  object: "category",
};

async function resolveRelationLabel(target: RelationTarget): Promise<{ label: string; icon: string }> {
  const fallback = `${target.type} #${target.id}`;
  try {
    if (target.type === "document") {
      const document = await getDocument(target.id);
      return { label: document.path || fallback, icon: "description" };
    }
    if (target.type === "asset") {
      const asset = await getAsset(target.id);
      const icon = asset.type === "video" ? "movie"
        : asset.type === "audio" ? "audio_file"
        : asset.type === "document" ? "description"
        : "image";
      return { label: asset.path || fallback, icon };
    }
    const detail = await getObject(target.id);
    return {
      label: detail.object.path || fallback,
      icon: detail.object.type === "folder" ? "folder" : "category",
    };
  } catch {
    return { label: fallback, icon: KIND_ICONS[target.type] ?? "link" };
  }
}

function iconSpan(doc: Document, name: string): HTMLSpanElement {
  const span = doc.createElement("span");
  span.className = "tonkago-editor-icon";
  span.setAttribute("aria-hidden", "true");
  span.textContent = name;
  return span;
}

function iconButton(doc: Document, icon: string, ariaLabel: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "tonkago-relation-btn";
  button.setAttribute("aria-label", ariaLabel);
  button.disabled = disabled;
  button.appendChild(iconSpan(doc, icon));
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    onClick();
  });
  return button;
}

export function attachRelationEditable(
  marker: HTMLElement,
  kind: "core/relation" | "core/relations",
  choose: (onPick: (target: RelationTarget) => void) => void,
  change: (data: Record<string, unknown>) => void,
) {
  const doc = marker.ownerDocument;
  const data = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}") as { value?: RelationTarget | null; values?: RelationTarget[] };
  let values = kind === "core/relation" ? (data.value ? [data.value] : []) : (data.values ?? []);
  const list = doc.createElement("div");
  list.className = "tonkago-relation-list";
  const add = doc.createElement("button");
  add.type = "button";
  add.className = "tonkago-relation-add";
  add.append(iconSpan(doc, "add"));
  const addLabel = doc.createElement("span");
  addLabel.textContent = kind === "core/relation" ? t("selector.pick_element") : t("documents.relation_add");
  add.appendChild(addLabel);

  const addTarget = (target: RelationTarget) => {
    if (kind === "core/relation") {
      values = [target];
    } else if (!values.some((value) => value.type === target.type && value.id === target.id)) {
      values = [...values, target];
    } else {
      return;
    }
    update();
  };

  const update = () => {
    change(kind === "core/relation" ? { value: values[0] ?? null } : { values: [...values] });
    show();
  };

  const show = () => {
    list.replaceChildren();
    values.forEach((value, index) => {
      const row = doc.createElement("div");
      row.className = "tonkago-relation-chip";
      const icon = iconSpan(doc, KIND_ICONS[value.type] ?? "link");
      const label = doc.createElement("span");
      label.className = "tonkago-relation-label";
      label.textContent = `${value.type} #${value.id}`;
      row.append(icon, label);
      void resolveRelationLabel(value).then((resolved) => {
        if (!label.isConnected) return;
        label.textContent = resolved.label;
        icon.textContent = resolved.icon;
      });
      if (kind === "core/relations") {
        row.append(
          iconButton(doc, "keyboard_arrow_up", t("documents.relation_move_up"), index === 0, () => {
            const next = [...values];
            [next[index], next[index - 1]] = [next[index - 1], next[index]];
            values = next;
            update();
          }),
          iconButton(doc, "keyboard_arrow_down", t("documents.relation_move_down"), index >= values.length - 1, () => {
            const next = [...values];
            [next[index], next[index + 1]] = [next[index + 1], next[index]];
            values = next;
            update();
          }),
        );
      }
      row.appendChild(iconButton(doc, "close", t("documents.remove_relation", { type: value.type, id: value.id }), false, () => {
        values = values.filter((_, i) => i !== index);
        update();
      }));
      list.appendChild(row);
    });
  };

  add.addEventListener("click", () => choose(addTarget));

  const droppedKind = (types: readonly string[]): ElementSelectorKind | null =>
    types.includes("text/tonkago-document") ? "document"
      : types.includes("text/tonkago-asset") ? "asset"
      : types.includes("text/tonkago-object") ? "object"
      : null;
  marker.addEventListener("dragover", (event) => {
    if (!droppedKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : [])) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    marker.classList.add("tonkago-relation-drag");
  });
  marker.addEventListener("dragleave", () => {
    marker.classList.remove("tonkago-relation-drag");
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.classList.remove("tonkago-relation-drag");
    const dropped = droppedKind(event.dataTransfer?.types ? Array.from(event.dataTransfer.types) : []);
    if (!dropped || !event.dataTransfer) return;
    const id = Number(event.dataTransfer.getData(`text/tonkago-${dropped}`));
    if (!Number.isSafeInteger(id) || id < 1) return;
    addTarget({ type: dropped, id });
  });

  marker.append(list, add);
  show();
}
