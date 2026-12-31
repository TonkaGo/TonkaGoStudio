// Review of the suggested texts and tags of an image. Nothing is taken over
// without a choice: texts go into the form, tags are assigned on apply.
import { useEffect, useState } from "react";

import type { Asset, AssetMetadata } from "../../../api/assets";
import { assignElementTag, elementExtras, listTags, type Tag } from "../../../api/elements";
import type { Language } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import type { ModuleAssetTextToolSpec } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { FlagIcon, languageRegionCode } from "../../ui/FlagIcon";
import { Modal } from "../../ui/Modal";
import { tagPath } from "../../ui/TagTreePicker";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { suggestionPatch, tagSuggestions, textSuggestions, type SuggestedField, type TextSuggestion } from "./assetSuggestions";
import { StudioCheckbox } from "../../ui/StudioFormElements";
import { StudioButton } from "../../ui/StudioButton";

const FIELD_LABELS = {
  alt: "assets.meta_alt",
  title: "assets.title",
  seo_description: "assets.seo_description",
} as const satisfies Record<SuggestedField, string>;

export function AssetSuggestDialog({ tool, asset, metadata, languages, onPatch, onClose }: {
  tool: ModuleAssetTextToolSpec;
  asset: Asset;
  metadata: AssetMetadata;
  languages: Language[];
  onPatch: (entry: Partial<AssetMetadata>) => void;
  onClose: () => void;
}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken) ?? "";
  const [result, setResult] = useState<{ texts: TextSuggestion[]; tags: Tag[]; all: Tag[] } | null>(null);
  const [failure, setFailure] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        // Users who may not list tags get suggestions for the texts only.
        const [all, assigned] = await Promise.all([
          listTags().catch((): Tag[] => []),
          elementExtras("asset", asset.id).then((extras) => (extras.tags ?? []).map((tag) => tag.id)).catch((): number[] => []),
        ]);
        if (!active) return;
        const answer = await tool.send({ asset_id: asset.id, tags: all.map((tag) => ({ id: tag.id, name: tagPath(all, tag).slice(1) })) });
        if (!active) return;
        const texts = textSuggestions(answer, metadata, languages.map((language) => language.code));
        setResult({ texts, tags: tagSuggestions(answer, all, assigned), all });
        setChosen(new Set(texts.filter((entry) => !entry.current).map((entry) => entry.key)));
      } catch (err) {
        if (active) setFailure(messageOf(err));
      }
    })();
    return () => { active = false; };
    // One request per opened dialog: each one costs money.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (key: string) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  const apply = async () => {
    if (!result) return;
    setBusy(true);
    const texts = result.texts.filter((entry) => chosen.has(entry.key));
    const tags = result.tags.filter((tag) => chosen.has(`tag:${tag.id}`));
    try {
      for (const tag of tags) await assignElementTag(csrfToken, "asset", asset.id, tag.id);
    } catch (err) {
      pushErrorToast(messageOf(err));
      setBusy(false);
      return;
    }
    if (texts.length > 0) onPatch(suggestionPatch(metadata, texts));
    useToastStore.getState().push(t(texts.length > 0 ? "assets.suggest_applied" : "assets.suggest_tags_applied"), "success");
    onClose();
  };

  const empty = result !== null && result.texts.length === 0 && result.tags.length === 0;
  return (
    <Modal title={tool.label} subtitle={asset.filename} icon={tool.icon || "auto_awesome"} size="lg" onClose={onClose} closeDisabled={busy} dismissOnBackdrop={false}
      footer={<>
        <StudioButton disabled={busy} onClick={onClose}>{t("common.cancel")}</StudioButton>
        <StudioButton variant="primary" disabled={busy || chosen.size === 0} onClick={() => void apply()}>{t("common.apply")}</StudioButton>
      </>}
    >
      <div className="modal-form asset-suggest">
        {tool.description && <p className="hint">{tool.description}</p>}
        {failure ? <p className="hint" role="alert">{failure}</p>
          : !result ? <p className="hint" role="status">{t("assets.suggest_loading")}</p>
          : empty ? <p className="hint" role="status">{t("assets.suggest_none")}</p>
          : null}
        {result && languages.map((language) => {
          const rows = result.texts.filter((entry) => entry.language === language.code);
          return rows.length > 0 && (
            <fieldset key={language.code}>
              <legend><FlagIcon code={languageRegionCode(language.code)} size={14} /> {language.name}</legend>
              {rows.map((entry) => (
                <label key={entry.key} className="asset-suggest-row">
                  <StudioCheckbox checked={chosen.has(entry.key)} disabled={busy} onChange={() => toggle(entry.key)} />
                  <span>
                    <strong>{t(FIELD_LABELS[entry.field])}</strong>
                    <span lang={language.code}>{entry.text}</span>
                    {entry.current && <small>{t("assets.suggest_replaces", { text: entry.current })}</small>}
                  </span>
                </label>
              ))}
            </fieldset>
          );
        })}
        {result && result.tags.length > 0 && (
          <fieldset>
            <legend>{t("tags.title")}</legend>
            {result.tags.map((tag) => (
              <label key={tag.id} className="asset-suggest-row">
                <StudioCheckbox checked={chosen.has(`tag:${tag.id}`)} disabled={busy} onChange={() => toggle(`tag:${tag.id}`)} />
                <span>{tagPath(result.all, tag).slice(1)}</span>
              </label>
            ))}
            <p className="hint">{t("assets.suggest_tags_hint")}</p>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
