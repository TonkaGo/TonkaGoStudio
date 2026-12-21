import { StudioButton } from "../../ui/StudioButton";
import { StudioCheckbox } from "../../ui/StudioFormElements";
import { useEffect, useState } from "react";

import { exportSchemaBundle, importSchemaBundle, type SchemaBundle } from "../../../api/schemaBundle";
import { listClasses } from "../../../api/endpoints";
import { listFieldCollections } from "../../../api/fieldcollections";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { useSchemaBulkStore } from "./schemaBulkStore";

interface Entry {
  key: string;
  label: string;
  group: string;
}

type SectionKey = "classes" | "fieldcollections";
const SECTIONS: SectionKey[] = ["classes", "fieldcollections"];

// SchemaBulkModals: the mass export/import dialogs,
// mounted once (StudioLayout) and opened from the administration
// navigation and the "Mehr" menus — a modal over the current view.
// Export: selection lists (classes, field collections, their select
// options, optional quantity values). Import: file, content preview,
// data-loss confirmation.

export function SchemaBulkModals() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const mode = useSchemaBulkStore((state) => state.mode);
  const close = useSchemaBulkStore((state) => state.close);
  const [entries, setEntries] = useState<Record<SectionKey, Entry[]>>({
    classes: [],
    fieldcollections: [],
  });
  const [selected, setSelected] = useState<Record<SectionKey, Set<string>>>({
    classes: new Set(),
    fieldcollections: new Set(),
  });
  const [includeSelectOptions, setIncludeSelectOptions] = useState(true);
  const [includeQuantityValues, setIncludeQuantityValues] = useState(false);
  const [importBundle, setImportBundle] = useState<SchemaBundle | null>(null);
  const [confirmDataLoss, setConfirmDataLoss] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mode) return;
    void listClasses()
      .then((classes) =>
        setEntries((current) => ({
          ...current,
          classes: classes.map((entry) => ({
            key: entry.key ?? String(entry.id),
            label: entry.name,
            group: entry.group_name ?? "",
          })),
        })),
      )
      .catch((err) => pushErrorToast(messageOf(err)));
    void listFieldCollections()
      .then((collections) =>
        setEntries((current) => ({
          ...current,
          fieldcollections: collections.map((entry) => ({
            key: entry.key,
            label: entry.title,
            group: entry.group_name ?? "",
          })),
        })),
      )
      .catch((err) => pushErrorToast(messageOf(err)));
  }, [mode]);

  const sectionLabel = (value: SectionKey) =>
    value === "classes" ? t("classes.nav") : t("collections.nav");

  const toggle = (value: SectionKey, key: string) => {
    setSelected((current) => {
      const next = new Set(current[value]);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...current, [value]: next };
    });
  };

  const selectAll = (value: SectionKey, all: boolean) => {
    setSelected((current) => ({
      ...current,
      [value]: all ? new Set(entries[value].map((entry) => entry.key)) : new Set(),
    }));
  };

  const hasSelection =
    selected.classes.size > 0 ||
    selected.fieldcollections.size > 0 ||
    includeQuantityValues;

  const doExport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await exportSchemaBundle(csrfToken ?? "", {
        classes: [...selected.classes],
        fieldcollections: [...selected.fieldcollections],
        selectoptions: includeSelectOptions ? [...selected.classes] : [],
        quantityvalues: includeQuantityValues,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "schema-bundle.json";
      link.click();
      URL.revokeObjectURL(url);
      close();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const readImportFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as SchemaBundle;
      setImportBundle(parsed);
      setConfirmDataLoss(false);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const doImport = async () => {
    if (!importBundle || busy) return;
    setBusy(true);
    try {
      const result = await importSchemaBundle(csrfToken ?? "", importBundle, confirmDataLoss);
      useToastStore.getState().push(t("schema.import_done"), "success");
      if (result.error) {
        pushErrorToast(result.error);
      }
      close();
    } catch (err) {
      pushErrorToast(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  if (!mode) return null;

  const selectionPanel = (value: SectionKey) => (
    <section key={value} className="schema-bulk-section">
      <header>
        <h3>{sectionLabel(value)}</h3>
        <span className="schema-bulk-count">{selected[value].size}/{entries[value].length}</span>
        {entries[value].length > 0 && (
          <span className="schema-bulk-actions">
            <button type="button" className="linklike" onClick={() => selectAll(value, true)}>
              {t("schema.select_all")}
            </button>
            <button type="button" className="linklike" onClick={() => selectAll(value, false)}>
              {t("schema.deselect_all")}
            </button>
          </span>
        )}
      </header>
      <div className="schema-bulk-list">
        {entries[value].length === 0 && <p className="tree-empty">{t("schema.nothing_available")}</p>}
        {entries[value].map((entry) => (
          <label key={entry.key} className="schema-bulk-entry">
            <StudioCheckbox
              checked={selected[value].has(entry.key)}
              onChange={() => toggle(value, entry.key)}
            />
            <span>{entry.label}</span>
            <span className="schema-bulk-key">{entry.key}</span>
          </label>
        ))}
      </div>
    </section>
  );

  const footer = mode === "export" ? (
    <>
      <button type="button" onClick={close}>
        {t("common.cancel")}
      </button>
      <StudioButton variant="primary" disabled={!hasSelection || busy} onClick={() => void doExport()}>
        {t("schema.export")}
      </StudioButton>
    </>
  ) : (
    <>
      {importBundle ? (
        <button
          type="button"
          onClick={() => {
            setImportBundle(null);
            setConfirmDataLoss(false);
          }}
        >
          {t("common.back")}
        </button>
      ) : (
        <button type="button" onClick={close}>
          {t("common.cancel")}
        </button>
      )}
      <StudioButton variant="primary" disabled={!importBundle || busy} onClick={() => void doImport()}>
        {t("schema.import")}
      </StudioButton>
    </>
  );

  return (
    <Modal
      title={mode === "export" ? t("schema.bulk_export") : t("schema.bulk_import")}
      onClose={close}
      className="schema-bulk-modal"
      icon={mode === "export" ? "download" : "upload"}
      footer={footer}
    >
      {mode === "export" ? (
        <>
          {SECTIONS.map(selectionPanel)}
          <div className="schema-bulk-options">
            <label className="schema-bulk-entry">
              <StudioCheckbox
                checked={includeSelectOptions}
                onChange={(event) => setIncludeSelectOptions(event.target.checked)}
              />
              <span>{t("schema.include_selectoptions")}</span>
            </label>
            <label className="schema-bulk-entry">
              <StudioCheckbox
                checked={includeQuantityValues}
                onChange={(event) => setIncludeQuantityValues(event.target.checked)}
              />
              <span>{t("schema.include_quantityvalues")}</span>
            </label>
          </div>
        </>
      ) : (
        <>
          {!importBundle && (
            <label className="schema-bulk-drop">
              <Icon name="upload_file" aria-hidden />
              <span>{t("schema.drop_file")}</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readImportFile(file);
                  event.target.value = "";
                }}
              />
            </label>
          )}
          {importBundle && (
            <>
              <section className="schema-bulk-section">
                <header>
                  <h3>{t("schema.bundle_content")}</h3>
                </header>
                <p>
                  {t("classes.nav")}: {importBundle.classes?.length ?? 0} · {t("collections.nav")}:{" "}
                  {importBundle.fieldcollections?.length ?? 0} · {t("selectoptions.nav")}:{" "}
                  {importBundle.selectoptions?.length ?? 0} · {t("quantityvalues.nav")}:{" "}
                  {importBundle.quantityvalues?.length ?? 0}
                </p>
              </section>
              {(importBundle.classes?.length ?? 0) > 0 && (
                <label className="schema-bulk-warning">
                  <StudioCheckbox
                    checked={confirmDataLoss}
                    onChange={(event) => setConfirmDataLoss(event.target.checked)}
                  />
                  <span>{t("schema.confirm_data_loss")}</span>
                </label>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
