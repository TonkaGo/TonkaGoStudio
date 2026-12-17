// Admin mode of the object editor: lets users with the objects.admin_mode
// permission change locked ("not editable") class fields. Held in memory
// only, so every new session starts with the protection on; api/client.ts
// sends it as a header and the server verifies the permission.
import { create } from "zustand";

interface AdminModeState {
  on: boolean;
  set: (on: boolean) => void;
}

export const useAdminModeStore = create<AdminModeState>((set) => ({
  on: false,
  set: (on) => set({ on }),
}));

// isFieldLocked mirrors the server: the flag, or a type that only code
// or the double opt-in flow sets.
export function isFieldLocked(field: { locked?: boolean; type: string }): boolean {
  return field.locked === true || field.type === "newsletterconfirmed";
}
