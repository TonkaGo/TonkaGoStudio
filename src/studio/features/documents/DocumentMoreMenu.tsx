import type { Document } from "../../../api/documents";
import type { Language } from "../../../api/languages";
import { useT } from "../../i18n";
import { useSdkStore } from "../../sdk/sdkStore";
import { FlagIcon } from "../../ui/FlagIcon";
import { FooterMoreMenu, type FooterMoreMenuItem } from "../../ui/FooterMoreMenu";
import { languageFlagCode } from "../../ui/LanguagePicker";

interface Props {
  onOpen: () => void;
  linkedMembers: Document[];
  availableLanguages: Language[];
  onLinkExisting: () => void;
  onOpenMember: (member: Document) => void;
  onUnlinkMember: (member: Document) => void;
  onCreateTranslation: (language: string, inherit: boolean) => void;
  onOpenLivePage: () => void;
  onOpenPreviewWindow: () => void;
  onShareLinks: () => void;
  // E-mail documents: test send to one address.
  onSendTest?: () => void;
  // Current document for bundle editor actions (SDK registry).
  currentDocument: Document;
}

export function DocumentMoreMenu(props: Props) {
  const t = useT();
  const actions = useSdkStore((state) => state.editorActions).filter((action) => action.kind === "document");
  const doc = props.currentDocument;
  const members = (onPick: (member: Document) => void) => props.linkedMembers.map((member) => ({
    label: member.path || member.key, code: member.language || "—", onClick: () => onPick(member),
  }));
  const languages = (inherit: boolean) => props.availableLanguages.map((language) => ({
    label: language.name, code: language.code,
    leading: <FlagIcon code={languageFlagCode(language.code)} size={16} />,
    onClick: () => props.onCreateTranslation(language.code, inherit),
  }));
  const items: FooterMoreMenuItem[] = [
    { label: t("documents.translation"), icon: "translate", children: [
      { label: t("documents.translation_link_existing"), icon: "link", onClick: props.onLinkExisting },
      { label: t("documents.translation_open"), icon: "folder_open", children: members(props.onOpenMember) },
      { label: t("documents.translation_unlink"), icon: "link_off", children: members(props.onUnlinkMember) },
      { label: t("documents.translation_new"), icon: "description",
        disabled: !props.availableLanguages.length,
        title: props.availableLanguages.length ? undefined : t("documents.no_target_language"),
        children: [
          { label: t("documents.translation_new_inherit"), icon: "subdirectory_arrow_left", children: languages(true) },
          ...languages(false),
        ] },
    ] },
    { label: t("documents.open_new_window"), icon: "open_in_new", onClick: props.onOpenLivePage },
    { label: t("documents.preview_new_window"), icon: "visibility", onClick: props.onOpenPreviewWindow },
  ];
  if (doc.type === "document" || doc.type === "email") {
    items.push({ label: t("share.menu"), icon: "link", onClick: props.onShareLinks });
  }
  if (props.onSendTest) {
    items.push({ label: t("documents.send_test"), title: t("documents.send_test_hint"), icon: "outgoing_mail", onClick: props.onSendTest });
  }
  if (actions.length) {
    items.push({ label: t("documents.ai_menu"), icon: "auto_awesome", children: actions.map((spec) => ({
      label: spec.label, icon: spec.icon ?? "extension",
      onClick: () => void spec.action({ id: doc.id, key: doc.key, path: doc.path, type: doc.type }),
    })) });
  }
  return <FooterMoreMenu label={t("documents.more")} items={items} onOpen={props.onOpen} />;
}
