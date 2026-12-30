// Settings of the selected layout element of a class.
import type { ClassLayoutNode } from "../../../api/types";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { StudioButton } from "../../ui/StudioButton";
import { StudioInput } from "../../ui/StudioFormElements";
import { layoutIcon, layoutTitle } from "./layoutTree";

export function LayoutInspector({
  node,
  onPatch,
  onRemove,
}: {
  node: ClassLayoutNode;
  onPatch: (patch: Partial<ClassLayoutNode>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const hasSettings = node.type === "tab" || node.type === "panel" || node.type === "group" ||
    node.type === "localizedfields" || node.type === "heading" || node.type === "note";
  return (
    <section className="class-layout-inspector-panel">
      <header>
        <Icon name={layoutIcon(node.type)} />
        <div>
          <h3>{layoutTitle(node.type)}</h3>
          <p>{t("schema.layout_element")}</p>
        </div>
      </header>
      {hasSettings ? (
        <>
          <label>
            {t("schema.caption")}
            <StudioInput value={node.title ?? ""} onChange={(event) => onPatch({ title: event.target.value })} />
          </label>
          <label>
            {t("schema.translation_key")}
            <StudioInput value={node.title_key ?? ""} onChange={(event) => onPatch({ title_key: event.target.value })} />
          </label>
          <label>
            {t("schema.note")}
            <StudioInput value={node.tooltip ?? ""} onChange={(event) => onPatch({ tooltip: event.target.value })} />
          </label>
          <label>
            {t("schema.hint_key_short")}
            <StudioInput value={node.tooltip_key ?? ""} onChange={(event) => onPatch({ tooltip_key: event.target.value })} />
          </label>
        </>
      ) : (
        <p className="hint">{t("schema.no_extra_settings")}</p>
      )}
      <StudioButton variant="danger" onClick={onRemove}>{t("schema.remove_layout_element")}</StudioButton>
    </section>
  );
}
