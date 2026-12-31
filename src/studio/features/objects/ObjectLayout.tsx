// Renders the form of an object from the layout of its class.
import { useContext, useState } from "react";

import type { FieldCollection } from "../../../api/fieldcollections";
import type { SelectOptionList } from "../../../api/selectoptions";
import type { ClassField, ClassLayoutNode } from "../../../api/types";
import { useT } from "../../i18n";
import { Icon } from "../../ui/Icon";
import { SectionSubnav } from "../../ui/SectionSubnav";
import { isFieldLocked, useAdminModeStore } from "../../ui/adminModeStore";
import { FieldInput } from "./FieldInput";
import type { LocalizedData } from "./objectData";
import { translateLayoutText } from "./objectFieldValues";
import { InheritanceContext } from "./objectInheritance";
import { StudioButton } from "../../ui/StudioButton";

// --- field rendering helpers ---

export function ObjectLayout({
  nodes,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  nodes: ClassLayoutNode[];
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  return (
    <div className="object-layout">
      <ObjectLayoutNodes
        nodes={nodes}
        fields={fields}
        collections={collections}
          optionLists={optionLists}
                translations={translations}
        selectedLanguage={selectedLanguage}
        data={data}
        localizedData={localizedData}
        onChange={onChange}
      />
    </div>
  );
}

function ObjectLayoutNodes({
  nodes,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  nodes: ClassLayoutNode[];
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  return (
    <>
      {nodes.map((node, index) => (
        <ObjectLayoutNode
          key={`${node.type}-${node.field ?? index}-${index}`}
          node={node}
          fields={fields}
          collections={collections}
          optionLists={optionLists}
                    translations={translations}
          selectedLanguage={selectedLanguage}
          data={data}
          localizedData={localizedData}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function ObjectLayoutNode({
  node,
  fields,
  collections,
  optionLists = [],
  translations,
  selectedLanguage,
  data,
  localizedData,
  onChange,
}: {
  node: ClassLayoutNode;
  fields: ClassField[];
  collections: FieldCollection[];
  optionLists?: SelectOptionList[];
  translations: Record<string, string>;
  selectedLanguage: string;
  data: Record<string, string>;
  localizedData: LocalizedData;
  onChange: (field: ClassField, value: string) => void;
}) {
  const t = useT();
  const adminMode = useAdminModeStore((state) => state.on);
  const [activeTab, setActiveTab] = useState(0);
  // Panel/group containers fold like the page settings sections:
  // open by default, the chevron in the legend toggles them.
  const [collapsed, setCollapsed] = useState(false);
  const inheritance = useContext(InheritanceContext);
  const children = node.children ?? [];
  const title = translateLayoutText(node.title_key, node.title, translations, true);
  const tooltip = translateLayoutText(node.tooltip_key, node.tooltip, translations);
  const renderChildren = (nodes: ClassLayoutNode[]) => (
    <ObjectLayoutNodes
      nodes={nodes}
      fields={fields}
      collections={collections}
          optionLists={optionLists}
      translations={translations}
      selectedLanguage={selectedLanguage}
      data={data}
      localizedData={localizedData}
      onChange={onChange}
    />
  );

  switch (node.type) {
    case "field": {
      const field = fields.find((candidate) => candidate.name === node.field);
      if (!field) {
        return <p role="alert">{t("objects.layout_unknown_field")} {node.field}</p>;
      }
      const own = inheritance?.hasOwn(field, selectedLanguage) ?? false;
      const wholeNull = inheritance?.wholeNull(field) ?? false;
      // The X sits in the field row; the disabled whole-null state keeps
      // its restore button in the hint line instead.
      const restore = inheritance && own && !wholeNull
        ? () => inheritance.reset(field, selectedLanguage)
        : undefined;
      return (
        <>
        <fieldset disabled={wholeNull || (isFieldLocked(field) && !adminMode)} className="object-field-scope" title={isFieldLocked(field) && !adminMode ? t("objects.field_locked") : undefined}>
        <FieldInput
          field={field}
          labelText={translateLayoutText(field.title_key, field.title || field.name, translations)}
          tooltipText={translateLayoutText(field.tooltip_key, field.tooltip, translations)}
          language={selectedLanguage}
          collections={collections}
          optionLists={optionLists}
                            inherited={!!inheritance && !own}
          onRestoreInheritance={restore}
          value={field.localized ? localizedData[field.name]?.[selectedLanguage] ?? "" : data[field.name] ?? ""}
          onChange={onChange}
        />
        </fieldset>
        {inheritance && own && wholeNull && (
          <div className="hint">
            <StudioButton onClick={() => inheritance.reset(field, selectedLanguage)}>{t("objects.reset_inheritance")}</StudioButton>
          </div>
        )}
        </>
      );
    }
    case "tabs": {
      const activeIndex = Math.min(activeTab, Math.max(children.length - 1, 0));
      const selected = children[activeIndex];
      return (
        <div className="object-layout-tabs">
          <SectionSubnav
            items={children.map((tab, index) => ({
              key: `${tab.title_key ?? tab.title ?? "tab"}-${index}`,
              label: translateLayoutText(tab.title_key, tab.title, translations, true),
              icon: "category",
            }))}
            activeKey={`${children[activeIndex]?.title_key ?? children[activeIndex]?.title ?? "tab"}-${activeIndex}`}
            onSelect={(key) => {
              const nextIndex = children.findIndex(
                (tab, index) => `${tab.title_key ?? tab.title ?? "tab"}-${index}` === key,
              );
              if (nextIndex >= 0) {
                setActiveTab(nextIndex);
              }
            }}
            ariaLabel={t("objects.categories")}
            showLabels="all"
          />
          {selected && (
            <div className="object-layout-tab-panel" role="tabpanel">
              {renderChildren(selected.children ?? [])}
            </div>
          )}
        </div>
      );
    }
    case "tab":
      return renderChildren(children);
    case "panel":
      return (
        <fieldset className="object-layout-panel">
          <legend>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title}</span>
            </button>
          </legend>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </fieldset>
      );
    case "group":
      return (
        <section className="object-layout-group">
          <h3>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title}</span>
            </button>
          </h3>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </section>
      );
    case "localizedfields":
      return (
        <fieldset className="object-layout-panel object-layout-localized-fields">
          <legend>
            <button
              type="button"
              className="object-layout-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={title || t("objects.localized_fields")}
              onClick={() => setCollapsed((prev) => !prev)}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} aria-hidden />
              <span>{title || t("objects.localized_fields")}</span>
            </button>
          </legend>
          {!collapsed && (
            <>
              {tooltip && <p className="hint">{tooltip}</p>}
              {renderChildren(children)}
            </>
          )}
        </fieldset>
      );
    case "heading":
      return <h3 className="object-layout-heading">{title}</h3>;
    case "note":
      return <p className="object-layout-note">{title}</p>;
    case "separator":
      return <hr className="object-layout-separator" />;
  }
}
