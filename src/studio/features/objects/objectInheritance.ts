// Inherited values of the object that is being edited.
import { createContext } from "react";

import type { ClassField } from "../../../api/types";

export interface InheritanceControls {
  hasOwn: (field: ClassField, language: string) => boolean;
  wholeNull: (field: ClassField) => boolean;
  origin: (field: ClassField, language: string) => number | undefined;
  reset: (field: ClassField, language: string) => void;
}

export const InheritanceContext = createContext<InheritanceControls | null>(null);
