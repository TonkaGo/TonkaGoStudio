// DocumentMoreMenu: the footer "Mehr" cascade menu of the document
// editor (editor-style). Level 1 lives inside the footer popover;
// deeper levels render as fixed-position portals on document.body
// so no overflow:hidden ancestor can clip them or steal their
// hover. Each level has its own anchor rect and the panels stack
// (translation stays mounted while a deep panel is open, "new"
// stays while "inherit" is open). One shared hover-intent timer
// keeps the whole cascade alive while the pointer travels between
// panels.
import { useT } from "../../i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { Document } from "../../../api/documents";
import type { Language } from "../../../api/languages";
import { Icon } from "../../ui/Icon";
import { languageFlagCode } from "../../ui/LanguagePicker";
import { FlagIcon } from "../../ui/FlagIcon";
import { useSdkStore, type ModuleEditorActionSpec } from "../../sdk/sdkStore";

interface Props {
  open: boolean;
  onToggle: () => void;
  linkedMembers: Document[];
  availableLanguages: Language[];
  onLinkExisting: () => void;
  onOpenMember: (member: Document) => void;
  onUnlinkMember: (member: Document) => void;
  onCreateTranslation: (language: string, inherit: boolean) => void;
  onOpenLivePage: () => void;
  onOpenPreviewWindow: () => void;
  // E-mail documents: test send to one address.
  onSendTest?: () => void;
  // Current document for bundle editor actions (SDK registry).
  currentDocument?: Document;
}

type CascadeLevel = "translation" | "ai" | "open" | "unlink" | "new" | "inherit";
type DeepLevel = Exclude<CascadeLevel, "translation" | "ai">;

const PANEL_WIDTH = 272; // matches width 17rem
const PANEL_GAP = 2; // touching, tiny overlap keeps hover continuous

interface PanelRect {
  left: number;
  top: number;
  flipLeft: boolean;
  dropDown: boolean;
}

export function DocumentMoreMenu({
  open,
  onToggle,
  linkedMembers,
  availableLanguages,
  onLinkExisting,
  onOpenMember,
  onUnlinkMember,
  onCreateTranslation,
  onOpenLivePage,
  onOpenPreviewWindow,
  onSendTest,
  currentDocument,
}: Props) {
  // Bundle editor actions (declarative integration + native SDK):
  // rendered as plain menu items in the same "Mehr" popover. The
  // studio only dispatches; endpoint logic stays in the bundle.
  // NOTE: never filter inside a zustand selector (new array per
  // access → infinite re-render, React error #185). Select the
  // stable array and memoize the filter.
  const allEditorActions = useSdkStore((state) => state.editorActions);
  const editorActions = useMemo(
    () => allEditorActions.filter((spec) => spec.kind === "document"),
    [allEditorActions],
  );
  const runEditorAction = (spec: ModuleEditorActionSpec) => {
    closeCascade();
    onToggle();
    if (!currentDocument) return;
    void spec.action({
      id: currentDocument.id,
      key: currentDocument.key,
      path: currentDocument.path,
      type: currentDocument.type,
    });
  };
  const t = useT();
  const [translationOpen, setTranslationOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [deep, setDeep] = useState<DeepLevel | null>(null);
  const [anchors, setAnchors] = useState<Partial<Record<CascadeLevel, PanelRect>>>({});
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      setDeep(null);
      setTranslationOpen(false);
      setAiOpen(false);
    }, 450);
  }, [cancelClose]);

  const closeCascade = useCallback(() => {
    cancelClose();
    setDeep(null);
    setTranslationOpen(false);
    setAiOpen(false);
  }, [cancelClose]);

  const openLevel = useCallback(
    (next: CascadeLevel, event: MouseEvent<HTMLElement>) => {
      cancelClose();
      const rect = event.currentTarget.getBoundingClientRect();
      const flipLeft = rect.right + PANEL_WIDTH > window.innerWidth - 8;
      const dropDown = rect.top < window.innerHeight * 0.45;
      const anchor: PanelRect = {
        left: flipLeft ? rect.left - PANEL_WIDTH + PANEL_GAP : rect.right - PANEL_GAP,
        top: dropDown ? rect.top : rect.bottom,
        flipLeft,
        dropDown,
      };
      setAnchors((prev) => ({ ...prev, [next]: anchor }));
      if (next === "ai") {
        setAiOpen(true);
        setTranslationOpen(false);
        setDeep(null);
      } else if (next === "translation") {
        setAiOpen(false);
        setTranslationOpen(true);
        setDeep(null);
      } else {
        setTranslationOpen(true);
        setDeep(next);
      }
    },
    [cancelClose],
  );

  useEffect(() => {
    if (!open) {
      setDeep(null);
      setTranslationOpen(false);
      setAiOpen(false);
      cancelClose();
    }
  }, [open, cancelClose]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  const panelProps = {
    onMouseMove: cancelClose,
    onMouseEnter: cancelClose,
    onMouseLeave: scheduleClose,
  };

  const portalPanel = (anchor: PanelRect | undefined, content: ReactNode, extraClass = "") =>
    anchor
      ? createPortal(
          <div
            className={`document-more-panel ${anchor.flipLeft ? "is-flipped" : ""} ${anchor.dropDown ? "is-drop-down" : ""} ${extraClass}`}
            style={{ left: anchor.left, top: anchor.top }}
            role="menu"
            {...panelProps}
          >
            {content}
          </div>,
          document.body,
        )
      : null;

  const memberRows = (action: (member: Document) => void) =>
    linkedMembers.length === 0 ? (
      <span className="document-more-heading">{t("documents.translation_none_linked")}</span>
    ) : (
      linkedMembers.map((member) => (
        <button
          key={member.id}
          type="button"
          className="document-more-item"
          onClick={() => action(member)}
        >
          <span className="document-more-member-label">{member.path || member.key}</span>
          <span className="document-more-member-code">[{member.language || "—"}]</span>
        </button>
      ))
    );

  const languageRows = (inherit: boolean) =>
    availableLanguages.map((language) => (
      <button
        key={language.code}
        type="button"
        className="document-more-item"
        onMouseEnter={() => {
          if (inherit) return;
          // Hovering a plain language row collapses the inherit level.
          setDeep("new");
        }}
        onClick={() => onCreateTranslation(language.code, inherit)}
      >
        <FlagIcon code={languageFlagCode(language.code)} size={16} />
        <span className="document-more-member-label">{language.name}</span>
        <span className="document-more-member-code">[{language.code}]</span>
      </button>
    ));

  return (
    <div className="document-more-menu document-more-root">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>
        {t("documents.more")} <Icon name={open ? "expand_less" : "expand_more"} aria-hidden />
      </button>

      {open && (
        <div
          className="document-more-popover"
          role="menu"
          onMouseMove={cancelClose}
          onMouseLeave={scheduleClose}
        >
          <div className={`document-more-item-host${translationOpen ? " is-open" : ""}`}>
            <button
              type="button"
              className="document-more-item"
              aria-haspopup="menu"
              onMouseEnter={(event) => openLevel("translation", event)}
            >
              <Icon name="translate" aria-hidden /> {t("documents.translation")}{" "}
              <Icon name="chevron_right" aria-hidden />
            </button>
          </div>
          <button
            type="button"
            className="document-more-item"
            onMouseEnter={closeCascade}
            onClick={() => {
              closeCascade();
              onOpenLivePage();
            }}
          >
            <Icon name="open_in_new" aria-hidden /> {t("documents.open_new_window")}
          </button>
          <button
            type="button"
            className="document-more-item"
            onMouseEnter={closeCascade}
            onClick={() => {
              closeCascade();
              onOpenPreviewWindow();
            }}
          >
            <Icon name="visibility" aria-hidden /> {t("documents.preview_new_window")}
          </button>
          {onSendTest && (
            <button
              type="button"
              className="document-more-item"
              title={t("documents.send_test_hint")}
              onMouseEnter={closeCascade}
              onClick={() => {
                closeCascade();
                onToggle();
                onSendTest();
              }}
            >
              <Icon name="outgoing_mail" aria-hidden /> {t("documents.send_test")}
            </button>
          )}
          {editorActions.length > 0 && (
            <div className={`document-more-item-host${aiOpen ? " is-open" : ""}`}>
              <button
                type="button"
                className="document-more-item"
                aria-haspopup="menu"
                onMouseEnter={(event) => openLevel("ai", event)}
                onClick={(event) => openLevel("ai", event)}
              >
                <Icon name="auto_awesome" aria-hidden /> {t("documents.ai_menu")}{" "}
                <Icon name="chevron_right" aria-hidden />
              </button>
            </div>
          )}
        </div>
      )}

      {open &&
        aiOpen &&
        portalPanel(
          anchors.ai,
          editorActions.map((spec) => (
            <button
              key={spec.key}
              type="button"
              className="document-more-item"
              onClick={() => runEditorAction(spec)}
            >
              <Icon name={spec.icon ?? "extension"} aria-hidden /> {spec.label}
            </button>
          )),
        )}

      {open &&
        translationOpen &&
        portalPanel(
          anchors.translation,
          <>
            <button
              type="button"
              className="document-more-item"
              onMouseEnter={() => setDeep(null)}
              onClick={() => {
                closeCascade();
                onLinkExisting();
              }}
            >
              <Icon name="link" aria-hidden /> {t("documents.translation_link_existing")}
            </button>
            <div
              className={`document-more-item-host${deep === "open" ? " is-open" : ""}`}
              onMouseEnter={(event) => {
                if (linkedMembers.length > 0) openLevel("open", event);
                else setDeep(null);
              }}
            >
              <button
                type="button"
                className={`document-more-item${linkedMembers.length === 0 ? " is-disabled" : ""}`}
                aria-haspopup="menu"
                aria-disabled={linkedMembers.length === 0}
                onClick={(event) => {
                  if (linkedMembers.length > 0) openLevel("open", event);
                }}
              >
                <Icon name="folder_open" aria-hidden /> {t("documents.translation_open")}{" "}
                <Icon name="chevron_right" aria-hidden />
              </button>
            </div>
            <div
              className={`document-more-item-host${deep === "unlink" ? " is-open" : ""}`}
              onMouseEnter={(event) => {
                if (linkedMembers.length > 0) openLevel("unlink", event);
                else setDeep(null);
              }}
            >
              <button
                type="button"
                className={`document-more-item${linkedMembers.length === 0 ? " is-disabled" : ""}`}
                aria-haspopup="menu"
                aria-disabled={linkedMembers.length === 0}
                onClick={(event) => {
                  if (linkedMembers.length > 0) openLevel("unlink", event);
                }}
              >
                <Icon name="link_off" aria-hidden /> {t("documents.translation_unlink")}{" "}
                <Icon name="chevron_right" aria-hidden />
              </button>
            </div>
            <div
              className={`document-more-item-host${deep === "new" || deep === "inherit" ? " is-open" : ""}`}
              onMouseEnter={(event) => openLevel(deep === "inherit" ? "inherit" : "new", event)}
            >
              <button type="button" className="document-more-item" aria-haspopup="menu">
                <Icon name="description" aria-hidden /> {t("documents.translation_new")}{" "}
                <Icon name="chevron_right" aria-hidden />
              </button>
            </div>
          </>,
          "document-more-panel-level1",
        )}

      {open &&
        deep === "open" &&
        portalPanel(anchors.open, memberRows(onOpenMember), "document-more-panel-deep")}

      {open &&
        deep === "unlink" &&
        portalPanel(anchors.unlink, memberRows(onUnlinkMember), "document-more-panel-deep")}

      {open &&
        (deep === "new" || deep === "inherit") &&
        portalPanel(
          anchors.new,
          <>
            <div
              className={`document-more-item-host${deep === "inherit" ? " is-open" : ""}`}
              onMouseEnter={(event) => openLevel("inherit", event)}
            >
              <button type="button" className="document-more-item" aria-haspopup="menu">
                <Icon name="subdirectory_arrow_left" aria-hidden />{" "}
                {t("documents.translation_new_inherit")} <Icon name="chevron_right" aria-hidden />
              </button>
            </div>
            {languageRows(false)}
          </>,
          "document-more-panel-deep",
        )}

      {open &&
        deep === "inherit" &&
        portalPanel(anchors.inherit, languageRows(true), "document-more-panel-deep document-more-panel-deepest")}
    </div>
  );
}
