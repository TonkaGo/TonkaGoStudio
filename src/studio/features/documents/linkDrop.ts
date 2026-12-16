import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";
import { refValue } from "../../linkRefs";

// resolveDroppedLink turns a tree drag (document/asset) into the stored
// link reference (document:<id> / asset:<id>) and a visible label. The
// server resolves the reference to the current URL, so dropped links
// survive moves and renames.
export async function resolveDroppedLink(
  kind: "document" | "asset",
  id: number,
): Promise<{ href: string; label: string } | null> {
  if (kind === "document") {
    const document = await getDocument(id);
    if (document.type !== "document" && document.type !== "link") {
      return null;
    }
    return {
      href: refValue("document", id),
      label: document.nav_name?.trim() ? document.nav_name.trim() : document.key,
    };
  }
  const asset = await getAsset(id);
  if (asset.type === "folder") {
    return null;
  }
  return {
    href: refValue("asset", id),
    label: asset.filename,
  };
}
