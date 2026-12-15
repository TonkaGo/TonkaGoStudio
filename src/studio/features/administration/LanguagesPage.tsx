// Languages page in the shared SettingsWorkspace layout:
// searchable language list (with flags) on the left, opened
// languages as sub-tabs above the editor, shared bottom bar
// (reload / new / export / import / delete / save) below.
import { useCallback, useEffect, useRef, useState } from "react";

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
import { SettingsWorkspace, useSettingsTabs } from "../../ui/SettingsWorkspace";
import { LanguageTab, type LanguageActions } from "./LanguageTab";

export function LanguagesPage() {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const [languages, setLanguages] = useState<Language[]>([]);
  const { openIds, activeId, select, close, reorder } = useSettingsTabs(null);
  const actionsRef = useRef(new Map<string, LanguageActions>());
  const [, setActionsTick] = useState(0);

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

  const registerActions = (id: string | number) => (actions: LanguageActions | null) => {
    const key = String(id);
    const previous = actionsRef.current.get(key);
    if (actions) {
      actionsRef.current.set(key, actions);
    } else {
      actionsRef.current.delete(key);
    }
    if (previous?.busy !== actions?.busy) {
      setActionsTick((current) => current + 1);
    }
  };

  const activeActions = activeId !== null ? actionsRef.current.get(String(activeId)) : undefined;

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
      }))}
      activeId={activeId}
      openIds={openIds}
      onSelect={select}
      onClose={(id) => {
        actionsRef.current.delete(String(id));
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
      onReload={() => void load()}
      footerActions={
        activeActions ? (
          <>
            <button
              type="button"
              className="document-footer-reload"
              aria-label={t("common.reload")}
              title={t("common.reload")}
              disabled={activeActions.busy}
              onClick={activeActions.reloadLanguage}
            >
              <Icon name="refresh" aria-hidden />
            </button>
            <FooterMoreMenu
              label={t("classes.more")}
              disabled={activeActions.busy}
              items={[
                { label: t("classes.export"), icon: "download", disabled: String(activeId) === "new", onClick: activeActions.exportLanguage },
                { label: t("classes.import"), icon: "upload", disabled: activeActions.busy, onClick: activeActions.importLanguage },
              ]}
            />
            <button type="button" className="context-danger" disabled={activeActions.busy || !activeActions.canDelete} onClick={activeActions.deleteLanguage}>
              {t("common.delete")}
            </button>
            <button type="button" className="context-danger" disabled={activeActions.busy} onClick={activeActions.discard}>
              {t("common.discard")}
            </button>
            <button type="button" className="primary" disabled={activeActions.busy} onClick={activeActions.save}>
              {t("common.save")}
            </button>
          </>
        ) : null
      }
    >
      {(active, open) =>
        open.length === 0 ? (
          <p className="hint">{t("languages.select_hint")}</p>
        ) : (
          open.map((id) => (
            <div key={String(id)} hidden={String(id) !== String(active)}>
              <LanguageTab
                code={String(id) === "new" ? "" : String(id)}
                embedded
                onActions={registerActions(id)}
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
        )
      }
    </SettingsWorkspace>
  );
}
