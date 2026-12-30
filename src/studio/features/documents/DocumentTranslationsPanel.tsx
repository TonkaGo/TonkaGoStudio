// Linked translations of a document.
import { useEffect, useState } from "react";

import {
  linkDocumentTranslation,
  listDocumentTranslations,
  unlinkDocumentTranslation,
  type Document,
} from "../../../api/documents";
import { useAuthStore } from "../../auth/authStore";
import { useT } from "../../i18n";
import { messageOf } from "../../shared/messages";
import { ElementSelector } from "../../ui/ElementSelector";
import { Icon } from "../../ui/Icon";
import { SidebarGroup } from "../../ui/SettingsSidebar";
import { StudioButton } from "../../ui/StudioButton";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import {
  confirmTranslation,
  listTranslationStatus,
  translationPill,
  type TranslationStatusRow,
} from "../translations/translationStatus";

// DocumentTranslationsPanel manages the language linking (editor-style
// translations): group members per language, link via the element
// selector, unlink per member.
export function DocumentTranslationsPanel({ documentId, revision }: { documentId: number; revision: unknown }) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [members, setMembers] = useState<Document[] | null>(null);
  const [states, setStates] = useState<TranslationStatusRow[]>([]);
  const [selectorOpen, setSelectorOpen] = useState(false);

  const load = () => {
    void listDocumentTranslations(documentId)
      .then(setMembers)
      .catch((err) => pushErrorToast(messageOf(err)));
    void listTranslationStatus({ documentId })
      .then((list) => setStates(list.rows))
      .catch((err) => pushErrorToast(messageOf(err)));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, revision]);

  const link = async (targetId: number) => {
    try {
      await linkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      setSelectorOpen(false);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const unlink = async (targetId: number) => {
    try {
      await unlinkDocumentTranslation(csrfToken ?? "", documentId, targetId);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const others = (members ?? []).filter((member) => member.id !== documentId);
  // Of a source all languages, of a translation only its own state.
  const own = states.find((row) => row.document_id === documentId);
  const missing = states.filter((row) => row.source_id === documentId && row.status === "missing");
  const confirm = async (row: TranslationStatusRow) => {
    try {
      await confirmTranslation(csrfToken ?? "", row);
      useToastStore.getState().push(t("translation_status.confirmed", { path: row.path }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
    load();
  };
  const stateOf = (row: TranslationStatusRow | undefined) => row && (
    <>
      <span className={`studio-pill ${translationPill[row.status]}`}>{t("translation_status." + row.status)}</span>
      {row.document_id !== 0 && row.status !== "current" && (
        <StudioButton icon="check"
          variant="icon-button"
          aria-label={t("translation_status.confirm")}
          title={t("translation_status.confirm")}
          onClick={() => void confirm(row)} />
      )}
    </>
  );
  return (
    <SidebarGroup
      title={t("documents.translations_section")}
      icon="translate"
      aside={(
        <button type="button" className="sidebar-link-button" onClick={() => setSelectorOpen(true)}>
          <Icon name="add_link" aria-hidden /> {t("documents.link_page")}
        </button>
      )}
    >
      {members === null ? (
        <p className="hint">{t("common.loading")}</p>
      ) : others.length === 0 ? (
        <p className="sidebar-empty">{t("documents.no_translations")}</p>
      ) : (
        <ul className="sidebar-list">
          {others.map((member) => (
            <li key={member.id}>
              <span className="sidebar-list-badge">{member.language || "—"}</span>
              <span className="sidebar-list-text" title={member.path}>{member.path}</span>
              {stateOf(states.find((row) => row.document_id === member.id && row.source_id === documentId))}
              <StudioButton icon="link_off"
                variant="icon-button"
                aria-label={t("documents.unlink")}
                title={t("documents.unlink")}
                onClick={() => void unlink(member.id)} />
            </li>
          ))}
        </ul>
      )}
      {(own || missing.length > 0) && (
        <ul className="sidebar-list">
          {own && (
            <li>
              <span className="sidebar-list-badge">{own.language}</span>
              <span className="sidebar-list-text">{t("translation_status.this_page")}</span>
              {stateOf(own)}
            </li>
          )}
          {missing.map((row) => (
            <li key={row.language}>
              <span className="sidebar-list-badge">{row.language}</span>
              <span className="sidebar-list-text" />
              {stateOf(row)}
            </li>
          ))}
        </ul>
      )}
      <ElementSelector
        open={selectorOpen}
        kinds={["document"]}
        title={t("documents.link_translation")}
        onClose={() => setSelectorOpen(false)}
        onPick={(_kind, id) => void link(id)}
      />
    </SidebarGroup>
  );
}
