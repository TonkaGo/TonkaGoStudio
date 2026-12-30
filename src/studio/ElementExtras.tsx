import { useCallback, useEffect, useState } from "react";

import {
  addElementNote,
  assignElementTag,
  assignTagsToChildren,
  deleteElementNote,
  deleteElementProperty,
  elementDependencies,
  elementExtras,
  listElementSchedules,
  listTags,
  setElementProperty,
  unassignElementTag,
  type ElementDependencies,
  type ElementKind,
  type ElementNote,
  type ElementProperty,
  type ElementSchedule,
  type Tag,
} from "../api/elements";
import { useAuthStore } from "./auth/authStore";
import { DependencyView } from "./features/elements/DependencyView";
import { NoteList } from "./features/elements/NoteList";
import { PropertyList } from "./features/elements/PropertyList";
import { ScheduleView } from "./features/elements/ScheduleView";
import { TagList } from "./features/elements/TagList";
import { useT } from "./i18n";
import { messageOf } from "./shared/messages";
import { pushErrorToast, useToastStore } from "./ui/toastStore";
import { useOpenTab } from "./workspace/tabRoutes";

export type ExtrasSection = "eigenschaften" | "tags" | "notizen" | "abhaengigkeiten" | "zeitplan";

interface Props {
  kind: ElementKind;
  id: number;
  section: ExtrasSection;
  scheduleActions?: React.ReactNode;
  /** Reports staged (unsaved) property changes to the owning tab so
   *  the page dirty flag (`*`, close warning) covers properties
   *  exactly like editables — no separate save button. */
  onPropertiesDirtyChange?: (dirty: boolean) => void;
  /** Ref registration: the owning tab's Save flushes staged
   *  property changes through this callback. */
  propertiesSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}

export function ElementExtras({ kind, id, section, scheduleActions, onPropertiesDirtyChange, propertiesSaveRef }: Props) {
  const t = useT();
  const csrfToken = useAuthStore((state) => state.csrfToken);
  const openTab = useOpenTab();
  const [properties, setProperties] = useState<ElementProperty[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ElementNote[]>([]);
  const [dependencies, setDependencies] = useState<ElementDependencies | null>(null);
  const [schedules, setSchedules] = useState<ElementSchedule[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    void elementExtras(kind, id)
      .then((snapshot) => {
        setProperties(snapshot.properties);
        setTags(snapshot.tags);
        setNotes(snapshot.notes);
       ;
      })
      .catch((err) => {
        pushErrorToast(t("extras.load_failed"), messageOf(err));
       ;
      });
  }, [kind, id, t]);

  useEffect(load, [load]);

  const saveProperty = async (property: ElementProperty) => {
    setBusy(true);
   ;
    try {
      await setElementProperty(csrfToken ?? "", kind, id, property);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const removeProperty = async (key: string) => {
    setBusy(true);
   ;
    try {
      await deleteElementProperty(csrfToken ?? "", kind, id, key);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const applyTagsToChildren = async (tagIDs: number[]) => {
    try {
      await assignTagsToChildren(csrfToken ?? "", kind, id, tagIDs);
      useToastStore.getState().push(t("tags.applied_children", { count: tagIDs.length }), "success");
    } catch (err) {
      pushErrorToast(messageOf(err));
    }
  };

  const toggleTag = async (tag: Tag, assigned: boolean) => {
    setBusy(true);
   ;
    try {
      if (assigned) {
        await unassignElementTag(csrfToken ?? "", kind, id, tag.id);
      } else {
        await assignElementTag(csrfToken ?? "", kind, id, tag.id);
      }
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (title: string, description: string, type: string) => {
    setBusy(true);
   ;
    try {
      await addElementNote(csrfToken ?? "", kind, id, { title, description, type });
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const removeNote = async (noteId: number) => {
    setBusy(true);
   ;
    try {
      await deleteElementNote(csrfToken ?? "", kind, id, noteId);
      load();
    } catch (err) {
      pushErrorToast(messageOf(err));
     ;
    } finally {
      setBusy(false);
    }
  };

  const loadAllTags = useCallback(() => {
    void listTags()
      .then(setAllTags)
      .catch((err) => setError(messageOf(err)));
  }, []);

  const loadDependencies = useCallback(() => {
    void elementDependencies(kind, id)
      .then(setDependencies)
      .catch((err) => setError(messageOf(err)));
  }, [kind, id]);

  const loadSchedules = useCallback(() => {
    void listElementSchedules(kind, id)
      .then(setSchedules)
      .catch((err) => setError(messageOf(err)));
  }, [kind, id]);

  useEffect(() => {
    if (section === "tags") {
      loadAllTags();
    } else if (section === "abhaengigkeiten") {
      loadDependencies();
    } else if (section === "zeitplan") {
      loadSchedules();
    }
  }, [section, loadAllTags, loadDependencies, loadSchedules]);

  // openDependency jumps to the referenced element tab (editor-style
  // "locate in tree/editor").
  const openDependency = (targetKind: ElementKind, targetId: number) => {
    openTab({ kind: targetKind, title: `${t(`common.kind_${targetKind}`)} ${targetId}`, ref: targetId });
  };

  return (
    <section className="element-extras element-extras-controlled">
      {section === "eigenschaften" && (
        <PropertyList kind={kind} id={id} properties={properties} busy={busy} onSave={saveProperty} onRemove={removeProperty} onDirtyChange={onPropertiesDirtyChange} saveRef={propertiesSaveRef} />
      )}
      {section === "tags" && (
        <TagList
          tags={allTags.length > 0 ? allTags : tags}
          assigned={tags}
          busy={busy}
          onToggle={toggleTag}
          onApplyToChildren={applyTagsToChildren}
        />
      )}
      {section === "notizen" && <NoteList notes={notes} busy={busy} onAdd={addNote} onRemove={removeNote} />}
      {section === "abhaengigkeiten" && <DependencyView dependencies={dependencies} onOpen={openDependency} />}
      {section === "zeitplan" && scheduleActions}
      {section === "zeitplan" && (
        <ScheduleView
          kind={kind}
          id={id}
          schedules={schedules}
          onReload={loadSchedules}
        />
      )}
    </section>
  );
}
