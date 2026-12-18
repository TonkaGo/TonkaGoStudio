// Languages page in the shared SettingsWorkspace layout:
// searchable language list (with flags) on the left, opened
// languages as sub-tabs above the editor, shared action footer
// (reload / more: export, import / delete / discard / save) below.
import { useCallback, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { apiFetch } from "../../../api/client";
import { deleteLanguage, listLanguages, type Language } from "../../../api/languages";
import { useAuthStore } from "../../auth/authStore";
import { messageOf } from "../../shared/messages";
import { uiConfirm } from "../../ui/dialogs";
import { pushErrorToast, useToastStore } from "../../ui/toastStore";
import { Icon } from "../../ui/Icon";
import { FlagIcon } from "../../ui/FlagIcon";
import { languageFlagCode } from "../../ui/LanguagePicker";
import { FooterMoreMenu } from "../../ui/FooterMoreMenu";
import { SettingsWorkspace, useEditorRegistry, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { LanguageTab, type LanguageActions } from "./LanguageTab";

export function LanguagesPage({ initialCode }: { initialCode?: string } = {}) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [languages, setLanguages] = useState<Language[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(initialCode ? initialCode : null);
  const editors = useEditorRegistry<LanguageActions>(activeId);

  const load = useCallback(async () => {
    try {
      setLanguages(await listLanguages());
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeActions = editors.active;

  const exportByCode = async (code: string) => {
    try {
      const response = await apiFetch(`/languages/${encodeURIComponent(code)}/export`, {}, csrfToken ?? "");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `language-${code}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const deleteByCode = async (code: string, label: string) => {
    if (!(await uiConfirm(t("languages.delete_confirm", { name: label }), { title: t("common.delete"), confirmLabel: t("common.delete"), danger: true }))) {
      return;
    }
    try {
      await deleteLanguage(csrfToken ?? "", code);
      useToastStore.getState().push(t("languages.deleted", { name: label }), "success");
      close(code);
      void load();
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  return (
    <SettingsWorkspace
      items={languages.map((row) => ({
        id: row.code,
        label: `${row.name} (${row.code})`,
        icon: <FlagIcon code={languageFlagCode(row.code)} />,
        meta: row.is_default ? <span className="studio-pill is-primary">{t("common.default")}</span> : undefined,
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        editors.forget(id);
        close(id);
      }}
      onReorder={reorder}
      itemMenu={(item) => {
        const row = languages.find((candidate) => candidate.code === String(item.id));
        return [
          {
            label: t("classes.export"), icon: "download",
            action: () => void exportByCode(String(item.id)),
          },
          {
            label: t("common.delete"), icon: "delete", danger: true,
            disabled: row?.is_default ?? false,
            action: () => void deleteByCode(String(item.id), item.label),
          },
        ];
      }}
      onCreate={() => select("new")}
      createLabel={t("languages.new")}
      onReload={() => {
        void load();
        activeActions?.reloadLanguage();
      }}
      reloadDisabled={activeActions?.busy}
      editorActions={activeActions}
      dirtyIds={editors.dirtyIds}
      emptyHint={t("languages.select_hint")}
      footerActions={
        activeActions ? (
          <>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={activeActions.busy}
              items={[
                { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportLanguage },
                { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importLanguage },
              ]}
            />
            <button
              type="button"
              className="icon-button danger"
              aria-label={t("common.delete")}
              title={t("common.delete")}
              disabled={activeActions.busy || !activeActions.canDelete}
              onClick={activeActions.deleteLanguage}
            >
              <Icon name="delete" aria-hidden />
            </button>
          </>
        ) : null
      }
    >
      {(active, open) =>
        open.map((id) => (
          <div key={String(id)} className="settings-editor settings-editor-flush" hidden={String(id) !== String(active)}>
            <LanguageTab
              code={String(id) === "new" ? "" : String(id)}
              embedded
              onActions={editors.register(id)}
              onCreated={(code) => {
                select(code);
                close(String(id));
                void load();
              }}
              onDeleted={() => {
                close(String(id));
                void load();
              }}
            />
          </div>
        ))
      }
    </SettingsWorkspace>
  );
}
