// Asset tab with a left sub-navigation (Vorschau, Metadaten, Bild
// bearbeiten, Versionen). The focus point is picked directly on the
// image and stored in the metadata; the image editor crops/scales and
// creates a new version.

import { type SectionNavItem } from "../../ui/SectionSubnav";
import type { ExtrasSection } from "../../ElementExtras";


export type Section = "vorschau" | "metadaten" | "bearbeiten" | "versionen" | ExtrasSection;

export function assetSections(isImage: boolean, t: (key: string) => string): SectionNavItem<Section>[] {
  return [
    { key: "vorschau", label: t("common.preview"), icon: "visibility" },
    { key: "metadaten", label: t("assets.metadata_tab"), icon: "tune" },
    ...(isImage ? [{ key: "bearbeiten" as const, label: t("assets.edit_image"), icon: "image" }] : []),
    { key: "versionen", label: "Versionen", icon: "history" },
    { key: "eigenschaften", label: t("extras.properties"), icon: "tune" },
    { key: "abhaengigkeiten", label: t("extras.dependencies"), icon: "account_tree" },
    { key: "notizen", label: t("extras.notes"), icon: "notes" },
    { key: "tags", label: t("extras.tags"), icon: "sell" },
  ];
}

// FolderView lists the direct children of a folder; a row click opens
// the asset or folder tab of that child.
