import { getAsset } from "../../../api/assets";
import { getDocument } from "../../../api/documents";

// resolveDroppedLink turns a tree drag (document/asset) into the
// stored link target + visible label — the same site-relative
// formats the link field stores (/_tonkago/document/<id>,
// /asset/<id>), so dropped links resolve on the serving site and
// survive moves/renames.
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
      href: `/_tonkago/document/${id}`,
      label: document.nav_name?.trim() ? document.nav_name.trim() : document.key,
    };
  }
  const asset = await getAsset(id);
  if (asset.type === "folder") {
    return null;
  }
  return {
    href: `/asset/${id}`,
    label: asset.filename,
  };
}
