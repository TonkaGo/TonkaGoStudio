import { StudioButton } from "../../ui/StudioButton";
import { StudioSelect } from "../../ui/StudioSelect";
// AssetMetadataPanel: the "Metadaten" section of an asset — editable
// metadata on the left (base fields incl. alt text per language, and
// free custom entries edited inline in a table: name · type ·
// language · value), read-only facts on the right (file info and the
// metadata embedded in the file: EXIF, IPTC, XMP, ICC, container
// tags). An embedded value can be taken over as a custom entry.
import { useEffect, useMemo, useState } from "react";

import {
  getEmbeddedMetadata,
  localizedAssetMap,
  type Asset,
  type AssetCustomMetadata,
  type AssetCustomMetadataType,
  type AssetMetadata,
  type EmbeddedMetadataEntry,
} from "../../../api/assets";
import { listLanguages, type Language } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { useSdkStore, type ModuleAssetTextToolSpec } from "../../sdk/sdkStore";
import { messageOf } from "../../shared/messages";
import { FlagIcon, languageRegionCode } from "../../ui/FlagIcon";
import { Icon } from "../../ui/Icon";
import { StudioInput, StudioSearchInput, StudioSwitch, StudioTextarea } from "../../ui/StudioFormElements";
import { AssetSuggestDialog } from "./AssetSuggestDialog";

const CUSTOM_TYPES: AssetCustomMetadataType[] = ["input", "textarea", "checkbox", "date"];

// Groups shown expanded first (the ones people look for).
const PRIMARY_GROUPS = ["IFD0", "ExifIFD", "GPS", "XMP-dc", "IPTC", "Composite"];

function formatEmbeddedValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(formatEmbeddedValue).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function AssetMetadataPanel({
  asset,
  metadata,
  onPatch,
}: {
  asset: Asset;
  metadata: AssetMetadata;
  onPatch: (entry: Partial<AssetMetadata>) => void;
}) {
  const t = useT();
  const [languages, setLanguages] = useState<Language[]>([]);
  const [embedded, setEmbedded] = useState<EmbeddedMetadataEntry[] | null>(null);
  const [embeddedError, setEmbeddedError] = useState<string | null>(null);
  const [embeddedAvailable, setEmbeddedAvailable] = useState(true);
  const [filter, setFilter] = useState("");
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const textTools = useSdkStore((state) => state.assetTextTools);
  const [suggest, setSuggest] = useState<ModuleAssetTextToolSpec | null>(null);

  useEffect(() => {
    void listLanguages().then((rows) => setLanguages(rows.filter((row) => row.active))).catch(() => setLanguages([]));
  }, []);

  useEffect(() => {
    let active = true;
    setEmbedded(null);
    setEmbeddedError(null);
    void getEmbeddedMetadata(asset.id)
      .then((result) => {
        if (!active) return;
        setEmbeddedAvailable(result.available);
        setEmbedded(result.entries ?? []);
      })
      .catch((err) => { if (active) { setEmbedded([]); setEmbeddedError(messageOf(err)); } });
    return () => { active = false; };
    // Re-read after a new binary version (checksum changes).
  }, [asset.id, asset.checksum]);

  // The texts are localized; "" holds a value for every language (legacy
  // plain string), shown as placeholder.
  const alt = localizedAssetMap(metadata.alt);
  const titles = localizedAssetMap(metadata.title);
  const descriptions = localizedAssetMap(metadata.seo_description);
  const custom = metadata.custom ?? [];
  const altLanguages = useMemo(() => {
    const codes = [...new Set([
      ...languages.map((language) => language.code),
      ...Object.keys(alt),
      ...Object.keys(titles),
      ...Object.keys(descriptions),
    ].filter(Boolean))];
    return codes.length > 0 ? codes : ["de"];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [languages, metadata.alt, metadata.title, metadata.seo_description]);
  const defaultLanguage = languages.find((language) => language.is_default)?.code;
  const [textLanguage, setTextLanguage] = useState<string | null>(null);
  const activeLanguage = textLanguage && altLanguages.includes(textLanguage)
    ? textLanguage
    : defaultLanguage && altLanguages.includes(defaultLanguage) ? defaultLanguage : altLanguages[0];
  const languageName = (code: string) => languages.find((language) => language.code === code)?.name ?? code;

  const setCustom = (next: AssetCustomMetadata[]) => onPatch({ custom: next });
  const updateCustom = (index: number, entry: Partial<AssetCustomMetadata>) => {
    setCustom(custom.map((row, position) => {
      if (position !== index) return row;
      const merged = { ...row, ...entry };
      // Changing the type resets a value the new editor cannot show.
      if (entry.type && entry.type !== row.type) {
        merged.data = entry.type === "checkbox" ? false : typeof row.data === "string" ? row.data : "";
      }
      return merged;
    }));
  };
  const addCustom = (entry?: Partial<AssetCustomMetadata>) => {
    setCustom([...custom, { name: "", type: "input", language: "", data: "", ...entry }]);
  };
  const duplicateNames = new Set(
    custom
      .map((row) => `${row.name.trim()}|${row.language}`)
      .filter((key, index, all) => key !== "|" && all.indexOf(key) !== index),
  );

  // Embedded entries grouped, filtered by tag or value.
  const needle = filter.trim().toLowerCase();
  const groups = useMemo(() => {
    const byGroup = new Map<string, EmbeddedMetadataEntry[]>();
    for (const entry of embedded ?? []) {
      const text = formatEmbeddedValue(entry.value);
      if (needle && !entry.tag.toLowerCase().includes(needle) && !text.toLowerCase().includes(needle) && !entry.group.toLowerCase().includes(needle)) continue;
      const list = byGroup.get(entry.group) ?? [];
      list.push(entry);
      byGroup.set(entry.group, list);
    }
    return [...byGroup.entries()].sort(([a], [b]) => {
      const rank = (group: string) => {
        const index = PRIMARY_GROUPS.indexOf(group);
        return index < 0 ? PRIMARY_GROUPS.length : index;
      };
      return rank(a) - rank(b) || a.localeCompare(b);
    });
  }, [embedded, needle]);

  const ratio = asset.width && asset.height
    ? (() => {
        const divisor = gcd(asset.width, asset.height);
        return `${asset.width / divisor}:${asset.height / divisor}`;
      })()
    : "";
  const megapixels = asset.width && asset.height ? (asset.width * asset.height) / 1_000_000 : 0;

  const valueEditor = (row: AssetCustomMetadata, index: number) => {
    const label = row.name || t("assets.meta_value");
    switch (row.type) {
      case "checkbox":
        return <StudioSwitch checked={row.data === true} ariaLabel={label} onChange={(next) => updateCustom(index, { data: next })} />;
      case "textarea":
        return <StudioTextarea rows={2} aria-label={label} value={String(row.data ?? "")} onChange={(event) => updateCustom(index, { data: event.target.value })} />;
      case "date":
        return <StudioInput type="date" aria-label={label} value={String(row.data ?? "")} onChange={(event) => updateCustom(index, { data: event.target.value })} />;
      default:
        return <StudioInput aria-label={label} value={String(row.data ?? "")} onChange={(event) => updateCustom(index, { data: event.target.value })} />;
    }
  };

  return (
    <div className="asset-meta">
      <div className="asset-meta-column">
        <section className="studio-card">
          <header><Icon name="edit_note" aria-hidden /><h4>{t("assets.meta_base")}</h4>
            {asset.mime_type.startsWith("image/") && languages.length > 0 && textTools
              .filter((tool) => !tool.permission || hasPermission(tool.permission))
              .map((tool) => (
                <button key={tool.key} type="button" className="studio-card-head-action" disabled={asset.locked} title={tool.description} onClick={() => setSuggest(tool)}>
                  <Icon name={tool.icon || "auto_awesome"} aria-hidden /> {tool.label}
                </button>
              ))}
          </header>
          {suggest && (
            <AssetSuggestDialog tool={suggest} asset={asset} metadata={metadata} languages={languages} onPatch={onPatch} onClose={() => setSuggest(null)} />
          )}
          <div className="asset-meta-langtabs" role="tablist" aria-label={t("profile.language")}>
            {altLanguages.map((code) => {
              const filled = [alt[code], titles[code], descriptions[code]].filter((value) => value?.trim()).length;
              return (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  aria-selected={code === activeLanguage}
                  className={`asset-meta-langtab${code === activeLanguage ? " is-active" : ""}`}
                  title={`${languageName(code)} · ${filled}/3`}
                  onClick={() => setTextLanguage(code)}
                >
                  <FlagIcon code={languageRegionCode(code)} size={14} />
                  <span>{code}</span>
                  <span className={`asset-meta-fill is-${filled === 3 ? "full" : filled === 0 ? "empty" : "partial"}`} aria-hidden="true" />
                </button>
              );
            })}
          </div>
          <div className="studio-card-fields" role="tabpanel">
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("assets.meta_alt")}</span>
              <StudioInput
                value={alt[activeLanguage] ?? ""}
                placeholder={alt[""] ? t("assets.meta_all_languages_value", { value: alt[""] }) : undefined}
                onChange={(event) => onPatch({ alt: { ...alt, [activeLanguage]: event.target.value } })}
              />
            </label>
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("assets.title")}</span>
              <StudioInput
                value={titles[activeLanguage] ?? ""}
                placeholder={titles[""] ? t("assets.meta_all_languages_value", { value: titles[""] }) : undefined}
                onChange={(event) => onPatch({ title: { ...titles, [activeLanguage]: event.target.value } })}
              />
            </label>
            <label className="studio-field is-wide">
              <span className="studio-field-label">{t("assets.seo_description")}</span>
              <StudioTextarea
                rows={2}
                value={descriptions[activeLanguage] ?? ""}
                placeholder={descriptions[""] ? t("assets.meta_all_languages_value", { value: descriptions[""] }) : undefined}
                onChange={(event) => onPatch({ seo_description: { ...descriptions, [activeLanguage]: event.target.value } })}
              />
            </label>
            <label className="studio-field is-wide">
              <span className="studio-field-label">Copyright</span>
              <StudioInput value={metadata.copyright ?? ""} onChange={(event) => onPatch({ copyright: event.target.value })} />
              <span className="studio-field-hint">{t("assets.meta_copyright_hint")}</span>
              {metadata.source_url && /^https?:\/\//.test(metadata.source_url) && (
                <span className="studio-field-hint">
                  {t("assets.meta_source")}:{" "}
                  <a href={metadata.source_url} target="_blank" rel="noreferrer noopener">{metadata.source_url}</a>
                </span>
              )}
            </label>
            <label className="studio-field">
              <span className="studio-field-label">{t("assets.license")}</span>
              <StudioInput value={metadata.license ?? ""} placeholder="CC BY 4.0" onChange={(event) => onPatch({ license: event.target.value })} />
            </label>
            <label className="studio-field">
              <span className="studio-field-label">{t("assets.license_until")}</span>
              <StudioInput type="date" value={metadata.license_until ?? ""} onChange={(event) => onPatch({ license_until: event.target.value })} />
              <span className="studio-field-hint">{t("assets.license_hint")}</span>
            </label>
          </div>
        </section>

        <section className="studio-card">
          <header>
            <Icon name="list_alt" aria-hidden />
            <h4>{t("assets.meta_custom")}</h4>
            <span className="studio-pill">{custom.length}</span>
            <button type="button" className="studio-card-head-action" onClick={() => addCustom()}>
              <Icon name="add" aria-hidden /> {t("assets.meta_add")}
            </button>
          </header>
          {custom.length === 0 ? (
            <p className="asset-meta-empty">{t("assets.meta_custom_empty")}</p>
          ) : (
            <table className="asset-meta-table asset-meta-custom">
              <thead>
                <tr>
                  <th>{t("assets.meta_name")}</th>
                  <th>{t("assets.meta_type")}</th>
                  <th>{t("profile.language")}</th>
                  <th>{t("assets.meta_value")}</th>
                  <th aria-label={t("common.actions")} />
                </tr>
              </thead>
              <tbody>
                {custom.map((row, index) => {
                  const duplicate = duplicateNames.has(`${row.name.trim()}|${row.language}`);
                  return (
                    <tr key={index}>
                      <td>
                        <StudioInput
                          aria-label={t("assets.meta_name")}
                          className={duplicate || !row.name.trim() ? "is-invalid" : undefined}
                          title={duplicate ? t("assets.meta_duplicate") : undefined}
                          placeholder={t("assets.meta_name")}
                          value={row.name}
                          onChange={(event) => updateCustom(index, { name: event.target.value })}
                        />
                      </td>
                      <td>
                        <StudioSelect ariaLabel={t("assets.meta_type")} value={row.type} onChange={(selectedValue) => updateCustom(index, { type: selectedValue as AssetCustomMetadataType })}
                          options={CUSTOM_TYPES.map((type) => ({ value: type, label: t(`assets.meta_type_${type}` as never) }))}
                        />
                      </td>
                      <td>
                        <StudioSelect ariaLabel={t("profile.language")} value={row.language} onChange={(selectedValue) => updateCustom(index, { language: selectedValue })}
                          options={[
                            { value: "", label: t("assets.meta_all_languages") },
                            ...altLanguages.map((code) => ({ value: code, label: code })),
                          ]}
                        />
                      </td>
                      <td>{valueEditor(row, index)}</td>
                      <td>
                        <StudioButton icon="delete"
                          className="icon-button danger"
                          title={t("common.delete")}
                          aria-label={t("common.delete")}
                          onClick={() => setCustom(custom.filter((_, position) => position !== index))} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <div className="asset-meta-column">
        <section className="studio-card">
          <header><Icon name="description" aria-hidden /><h4>{t("assets.meta_file")}</h4></header>
          <dl className="asset-meta-facts">
            <dt>ID</dt><dd>{asset.id}</dd>
            <dt>{t("assets.meta_filename")}</dt><dd>{asset.filename}</dd>
            <dt>{t("assets.meta_mime")}</dt><dd>{asset.mime_type || "–"}</dd>
            <dt>{t("assets.meta_size")}</dt><dd>{formatBytes(asset.size_bytes)}</dd>
            {asset.width && asset.height ? (
              <>
                <dt>{t("assets.meta_dimensions")}</dt>
                <dd>
                  {asset.width} × {asset.height} px
                  <span className="asset-meta-muted"> · {megapixels.toLocaleString(undefined, { maximumFractionDigits: 1 })} MP · {ratio}</span>
                </dd>
              </>
            ) : null}
            <dt>{t("assets.meta_updated")}</dt><dd>{new Date(asset.updated_at).toLocaleString()}</dd>
            <dt>{t("assets.meta_checksum")}</dt><dd className="asset-meta-mono" title={asset.checksum}>{asset.checksum.slice(0, 16)}…</dd>
            <dt>{t("assets.meta_path")}</dt><dd className="asset-meta-mono">{asset.path}</dd>
          </dl>
        </section>

        <section className="studio-card asset-meta-embedded">
          <header>
            <Icon name="photo_camera" aria-hidden />
            <h4>{t("assets.meta_embedded")}</h4>
            {embedded && <span className="studio-pill">{embedded.length}</span>}
          </header>
          {embedded === null ? (
            <p className="asset-meta-empty">{t("common.loading")}</p>
          ) : embeddedError ? (
            <p className="asset-meta-empty" role="alert">{embeddedError}</p>
          ) : !embeddedAvailable ? (
            <p className="asset-meta-empty">{t("assets.meta_embedded_unavailable")}</p>
          ) : embedded.length === 0 ? (
            <p className="asset-meta-empty">{t("assets.meta_embedded_empty")}</p>
          ) : (
            <>
              <StudioSearchInput
                placeholder={t("assets.meta_embedded_filter")}
                aria-label={t("assets.meta_embedded_filter")}
                clearLabel={t("assets.meta_embedded_filter")}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
              {groups.length === 0 && <p className="asset-meta-empty">{t("assets.meta_embedded_none_match")}</p>}
              {groups.map(([group, entries], index) => (
                <details key={group} className="asset-meta-group" open={!!needle || index < 3}>
                  <summary>
                    <Icon name="expand_more" aria-hidden />
                    <span>{group}</span>
                    <span className="asset-meta-muted">{entries.length}</span>
                  </summary>
                  <table className="asset-meta-table">
                    <tbody>
                      {entries.map((entry) => {
                        const text = formatEmbeddedValue(entry.value);
                        return (
                          <tr key={entry.tag}>
                            <th scope="row" title={`${group}:${entry.tag}`}>{entry.tag}</th>
                            <td title={text}>{text}</td>
                            <td>
                              <StudioButton icon="add_circle"
                                variant="icon-button"
                                title={t("assets.meta_take_over")}
                                aria-label={`${t("assets.meta_take_over")}: ${entry.tag}`}
                                onClick={() => addCustom({ name: entry.tag, data: text, type: text.length > 80 ? "textarea" : "input" })} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </details>
              ))}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// cleanAssetMetadata prepares the metadata for saving: custom rows
// without a name are drafts and dropped, localized texts lose their
// empty languages (an emptied text falls back along the chain).
export function cleanAssetMetadata(metadata: AssetMetadata): AssetMetadata {
  const compact = (value: Record<string, string> | undefined) => {
    if (!value) return undefined;
    const entries = Object.entries(value).filter(([, text]) => text.trim() !== "");
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  };
  const next: AssetMetadata = { ...metadata };
  if (metadata.alt !== undefined) next.alt = compact(localizedAssetMap(metadata.alt));
  next.license = metadata.license?.trim() || undefined;
  next.license_until = metadata.license_until || undefined;
  if (metadata.title !== undefined) next.title = compact(localizedAssetMap(metadata.title));
  if (metadata.seo_description !== undefined) next.seo_description = compact(localizedAssetMap(metadata.seo_description));
  if (metadata.custom) {
    next.custom = metadata.custom
      .filter((row) => row.name.trim())
      .map((row) => ({ ...row, name: row.name.trim() }));
  }
  return next;
}
