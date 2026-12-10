import { t } from "../../i18n";
import type { ElementSelectorKind } from "../../ui/ElementSelector";

export interface RelationTarget {
  type: ElementSelectorKind;
  id: number;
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
  const add = doc.createElement("button");
  add.type = "button";
  add.textContent = kind === "core/relation" ? "Element auswählen" : "Element hinzufügen";
  const update = () => {
    change(kind === "core/relation" ? { value: values[0] ?? null } : { values: [...values] });
    show();
  };
  const show = () => {
    list.replaceChildren();
    values.forEach((value, index) => {
      const row = doc.createElement("div");
      const label = doc.createElement("span");
      label.textContent = `${value.type} #${value.id}`;
      const remove = doc.createElement("button");
      remove.type = "button";
      remove.textContent = "Entfernen";
      remove.setAttribute("aria-label", t("documents.remove_relation", { type: value.type, id: value.id }));
      remove.addEventListener("click", () => { values = values.filter((_, i) => i !== index); update(); });
      row.append(label, remove);
      if (kind === "core/relations") {
        for (const [direction, caption] of [[-1, "Nach oben"], [1, "Nach unten"]] as const) {
          const move = doc.createElement("button");
          move.type = "button";
          move.textContent = caption;
          move.disabled = index + direction < 0 || index + direction >= values.length;
          move.addEventListener("click", () => {
            const next = [...values];
            [next[index], next[index + direction]] = [next[index + direction], next[index]];
            values = next;
            update();
          });
          row.append(move);
        }
      }
      list.append(row);
    });
  };
  add.addEventListener("click", () => choose((target) => {
    if (kind === "core/relation") values = [target];
    else if (!values.some((value) => value.type === target.type && value.id === target.id)) values = [...values, target];
    else return;
    update();
  }));
  marker.append(list, add);
  show();
}
