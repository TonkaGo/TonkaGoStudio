import type { WysiwygStyle } from "../api/documents";
import { attachInlineEditable } from "./inlineEditable";
import { buildWysiwygEditor } from "./wysiwyg";

export function attachInlineBrickField(
  brick: HTMLElement,
  field: { name: string; label?: string; type: string },
  value: string,
  onChange: (value: string) => void,
  styles: WysiwygStyle[],
  selectInternalLink: (onPick: (url: string) => void) => void,
): boolean {
  const placements = Array.from(brick.querySelectorAll<HTMLElement>("[data-tonkago-brick-field]"))
    .filter((element) => element.getAttribute("data-tonkago-brick-field") === field.name);
  if (placements.length > 1) {
    console.error(`Mehrere Inline-Platzierungen für Blockfeld „${field.name}“; separates Feld wird verwendet.`);
  }
  if (placements.length !== 1) return false;
  const placement = placements[0];
  const label = field.label || field.name;
  if (field.type !== "input" && field.type !== "textarea" && field.type !== "wysiwyg") return false;
  placement.closest("a")?.addEventListener("click", (event) => event.preventDefault());
  if (field.type === "wysiwyg") {
    placement.replaceChildren();
    buildWysiwygEditor(brick.ownerDocument, placement, value, onChange, label, "1.5em", styles, selectInternalLink, true);
    return true;
  }
  if (field.type === "input" || field.type === "textarea") {
    attachInlineEditable(placement, field.type, value, label, onChange);
    return true;
  }
  return false;
}
