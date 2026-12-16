import { create } from "zustand";

// Store for the schema mass transfer dialogs: opened from the
// Administration navigation (Konfiguration → Massenexport/Massenimport)
// and the "Mehr" menus of the classes/field-collections pages — the
// modal renders over the current view (host mounted once in the
// StudioLayout).

export type SchemaBulkMode = "export" | "import";

interface SchemaBulkState {
  mode: SchemaBulkMode | null;
  open: (mode: SchemaBulkMode) => void;
  close: () => void;
}

export const useSchemaBulkStore = create<SchemaBulkState>((set) => ({
  mode: null,
  open: (mode) => set({ mode }),
  close: () => set({ mode: null }),
}));
