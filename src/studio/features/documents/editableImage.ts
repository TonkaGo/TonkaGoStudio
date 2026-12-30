import { ensureAssetFolderPath, getAsset, uploadAsset, type Asset } from "../../../api/assets";
import { t } from "../../i18n";
import { uiAlert } from "../../ui/dialogs";
import type { EditableContext } from "./editableContext";
import { editorIcon, editorMenuButton } from "./editorChrome";
import { assetAltText, assetTitleText, isImageDrag } from "./iframeEditableHelpers";
import type { ImageEditState } from "./iframeLayoutTypes";
import { createMediaZone } from "./mediaZone";

interface ImageHost {
  csrfToken: string;
  pick: (onPick: (asset: Asset) => void) => void;
  edit: (state: ImageEditState) => void;
  openAsset: (id: number) => void;
  locateAsset: (id: number) => void;
  // Crops and overlays are drawn by the server.
  refreshPreview: () => void;
}

// Image: menu, drop zone, upload and alternative text.
export function attachImageEditable({ doc, marker, patch }: EditableContext, host: ImageHost) {
  let imageData: Record<string, unknown> = {};
  try {
    imageData = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}") as Record<string, unknown>;
  } catch {
    imageData = {};
  }
  let menuOpen = false;
  const menuBtn = editorMenuButton(doc, { title: t("editor.image_options"), icon: "more_vert" });
  marker.style.position = "relative";
  marker.style.display = "block";
  const dropdownMenu = doc.createElement("div");
  dropdownMenu.className = "tonkago-media-menu";
  // The studio writes the empty-image drop zone (translated); the server
  // marker only says where it goes and may carry a stale asset id.
  let emptyPlaceholder = marker.querySelector<HTMLElement>(".tonkago-image-placeholder") ?? doc.createElement("div");
  const missingAssetID = emptyPlaceholder.dataset.missingAsset;
  const fresh = createMediaZone(doc, "add_photo_alternate", t("editor.drop_image"), t("editor.drop_image_short"));
  if (missingAssetID) {
    const hint = doc.createElement("span");
    hint.className = "tonkago-missing-asset-hint";
    hint.style.cssText = "display:block;font:12px/1.4 system-ui,sans-serif;color:#b00020;margin-top:4px;";
    hint.textContent = t("editor.missing_asset", { id: missingAssetID });
    fresh.append(hint);
  }
  if (emptyPlaceholder.isConnected) emptyPlaceholder.replaceWith(fresh);
  emptyPlaceholder = fresh;
  const closeMenu = () => {
    dropdownMenu.dataset.open = "false";
    menuOpen = false;
  };
  const addMenuItem = (label: string, icon: string, action: () => void) => {
    const item = doc.createElement("button");
    item.type = "button";
    item.append(editorIcon(doc, icon), doc.createTextNode(label));
    item.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      action();
      closeMenu();
    });
    dropdownMenu.appendChild(item);
  };
  const updateImage = (asset: Asset | null) => {
    const assetID = asset ? String(asset.id) : "";
    const changedAsset = String(imageData.asset_id ?? "") !== assetID;
    imageData = {
      ...imageData,
      asset_id: assetID,
      ...(changedAsset ? { crop: null, hotspots: [], marker: [] } : {}),
    };
    marker.setAttribute("data-tonkago-value", assetID);
    marker.setAttribute("data-tonkago-data", JSON.stringify(imageData));
    const languages = (marker.dataset.tonkagoLanguages ?? doc.documentElement.lang)
      .split(",")
      .flatMap((language) => [language.toLowerCase(), language.toLowerCase().split("-")[0]]);
    marker.dataset.tonkagoAssetAlt = asset ? assetAltText(asset.metadata, languages) : "";
    marker.dataset.tonkagoAssetTitle = asset ? assetTitleText(asset.metadata, languages) : "";
    const imageURL = asset
      ? `/admin/api/v1/assets/${encodeURIComponent(assetID)}/${marker.dataset.tonkagoThumbnail ? `thumb/${encodeURIComponent(marker.dataset.tonkagoThumbnail)}` : "content"}`
      : "";
    let figure = marker.querySelector<HTMLElement>("figure");
    marker.querySelectorAll(".tonkago-empty").forEach((element) => element.remove());
    if (!asset) {
      figure?.remove();
      figure = null;
      marker.insertBefore(emptyPlaceholder, altInput);
    } else {
      emptyPlaceholder.remove();
      if (!figure) {
        figure = doc.createElement("figure");
        figure.className = "tonkago-editable-image";
        marker.insertBefore(figure, altInput);
      }
      let image = figure.querySelector<HTMLImageElement>("img");
      if (!image) {
        image = doc.createElement("img");
        image.style.maxWidth = "100%";
        const picture = figure.querySelector("picture");
        (picture ?? figure).appendChild(image);
      }
      if (!figure.querySelector("figcaption") && typeof imageData.caption === "string" && imageData.caption) {
        const caption = doc.createElement("figcaption");
        caption.textContent = imageData.caption;
        figure.appendChild(caption);
      }
      image.src = imageURL;
      image.alt = String(imageData.alt || marker.dataset.tonkagoAssetAlt || "");
      image.title = marker.dataset.tonkagoAssetTitle ?? "";
      const sources = figure.querySelectorAll<HTMLSourceElement>("picture source");
      sources.forEach((source, index) => {
        const variant = `${imageURL}?variant=${index}`;
        source.srcset = `${variant}&density=1 1x, ${variant}&density=2 2x`;
      });
      if (image.hasAttribute("srcset")) {
        image.srcset = `${imageURL}?density=1 1x, ${imageURL}?density=2 2x`;
      }
    }
    if (figure) {
      figure.style.position = "relative";
      figure.append(menuBtn, dropdownMenu);
    } else {
      marker.append(menuBtn, dropdownMenu);
    }
    renderImageMenu();
    patch(imageData);
  };
  const applyImageData = (changes: Record<string, unknown>) => {
    imageData = { ...imageData, ...changes };
    marker.setAttribute("data-tonkago-data", JSON.stringify(imageData));
    patch(imageData);
    // Crop/hotspot/marker changes only show in the server-rendered
  // preview (like the editor regenerating the editable): refresh
    // just this editable once the draft write has landed.
    if ("crop" in changes || "hotspots" in changes || "marker" in changes) {
      host.refreshPreview();
    }
  };
  const openImageEdit = (mode: "crop" | "hotspots") => {
    const assetID = Number(imageData.asset_id ?? marker.getAttribute("data-tonkago-value"));
    if (!Number.isSafeInteger(assetID) || assetID < 1) return;
    host.edit({
      assetId: assetID,
      thumbnail: marker.dataset.tonkagoThumbnail ?? "",
      mode,
      data: { ...imageData },
      apply: applyImageData,
    });
  };
  const uploadInput = doc.createElement("input");
  uploadInput.type = "file";
  uploadInput.accept = "image/*";
  uploadInput.style.display = "none";
  uploadInput.addEventListener("change", () => {
    const file = uploadInput.files?.[0];
    uploadInput.value = "";
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      void uiAlert(t("bricks.pick_image_file"), { title: t("bricks.invalid_file_type") });
      return;
    }
    void (async () => {
      const files = [file.name];
      window.dispatchEvent(new CustomEvent("tonkago:upload-start", { detail: { files } }));
      try {
        const configuredFolderID = marker.dataset.tonkagoUploadFolderId ?? "";
        let parentID: number;
        if (configuredFolderID) {
          const parsedID = Number(configuredFolderID);
          if (!Number.isSafeInteger(parsedID) || parsedID < 1) throw new Error(t("bricks.upload_folder_invalid"));
          const folder = await getAsset(parsedID);
          if (folder.type !== "folder") throw new Error(t("bricks.upload_target_not_folder"));
          parentID = folder.id;
        } else {
          const configuredPath = marker.dataset.tonkagoUploadPath || "uploads";
          parentID = (await ensureAssetFolderPath(host.csrfToken, configuredPath)).id;
        }
        const uploaded = await uploadAsset(host.csrfToken, parentID, file);
        updateImage(uploaded);
        window.dispatchEvent(new CustomEvent("tonkago:upload-progress", {
          detail: { file: file.name, index: 0, total: 1, status: "done" },
        }));
      } catch (error) {
        const message = error instanceof Error ? error.message : t("editor.image_upload_failed");
        window.dispatchEvent(new CustomEvent("tonkago:upload-progress", {
          detail: { file: file.name, index: 0, total: 1, status: "error", message },
        }));
        void uiAlert(message, { title: t("bricks.image_upload_failed") });
      } finally {
        window.dispatchEvent(new CustomEvent("tonkago:upload-finished"));
      }
    })();
  });
  marker.appendChild(uploadInput);
  const renderImageMenu = () => {
    dropdownMenu.replaceChildren();
    addMenuItem(t("image.menu_search"), "search", () => host.pick(updateImage));
    const currentAssetID = Number(imageData.asset_id ?? marker.getAttribute("data-tonkago-value"));
    if (Number.isSafeInteger(currentAssetID) && currentAssetID > 0) {
      addMenuItem(t("image.menu_crop"), "crop", () => openImageEdit("crop"));
      addMenuItem(t("image.menu_overlays"), "marker", () => openImageEdit("hotspots"));
      addMenuItem(t("image.menu_open"), "open", () => host.openAsset(currentAssetID));
      addMenuItem(t("image.menu_tree"), "tree", () => host.locateAsset(currentAssetID));
    }
    addMenuItem(t("image.menu_upload"), "upload", () => uploadInput.click());
    addMenuItem(t("image.menu_clear"), "delete", () => updateImage(null));
  };
  renderImageMenu();
  emptyPlaceholder.addEventListener("click", () => host.pick(updateImage));
  menuBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    menuOpen = !menuOpen;
    dropdownMenu.dataset.open = menuOpen ? "true" : "false";
  });
  const closeOnOutside = (event: Event) => {
    // Own menu clicks run their action first (item handler);
    // the capture phase must not swallow them.
    if (!menuOpen || dropdownMenu.contains(event.target as Node) || event.target === menuBtn) return;
    closeMenu();
  };
  doc.addEventListener("click", closeOnOutside, true);
  marker.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (isImageDrag(event)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      marker.style.outline = "2px dashed #b86828";
    }
  });
  marker.addEventListener("dragleave", () => {
    marker.style.outline = "";
  });
  marker.addEventListener("drop", (event) => {
    event.preventDefault();
    marker.style.outline = "";
    const assetID = event.dataTransfer?.getData("text/tonkago-asset");
    const id = assetID ? Number(assetID) : 0;
    if (!Number.isSafeInteger(id) || id < 1 || !isImageDrag(event)) {
      return;
    }
    void getAsset(id).then((asset) => {
      if (asset.type !== "image") throw new Error(t("bricks.pick_image"));
      updateImage(asset);
    }).catch((error: unknown) => {
      void uiAlert(error instanceof Error ? error.message : t("bricks.image_apply_failed"), { title: t("bricks.image_pick_failed") });
    });
  });
  const altInput = doc.createElement("input");
  altInput.type = "text";
  altInput.value = typeof imageData.alt === "string" ? imageData.alt : "";
  altInput.placeholder = t("editor.alt_placeholder");
  altInput.className = "tonkago-media-alt";
  altInput.addEventListener("input", () => {
    imageData = { ...imageData, alt: altInput.value };
    const image = marker.querySelector<HTMLImageElement>("figure img");
    if (image) image.alt = altInput.value || marker.dataset.tonkagoAssetAlt || "";
    patch(imageData);
  });
  marker.appendChild(altInput);
  const figure = marker.querySelector<HTMLElement>("figure");
  if (figure) {
    figure.style.position = "relative";
    // Editmode media comes from the rights-checked admin routes
  // (like the editor), not the public thumb URLs: draft or
    // unpublished references would 404 publicly. Responsive
    // sources are dropped in the editor; the admin thumbnail
    // is enough here.
    const initialAssetID = marker.getAttribute("data-tonkago-value") ?? "";
    const initialImg = figure.querySelector<HTMLImageElement>("img");
    if (initialImg && initialAssetID) {
      // Keep a signed server-side crop (region query) of the preview.
      const renderedQuery = new URL(initialImg.getAttribute("src") ?? "", doc.baseURI).search;
      const regionQuery = renderedQuery.includes("region=") ? renderedQuery : "";
      const thumb = marker.dataset.tonkagoThumbnail;
      initialImg.src = `/admin/api/v1/assets/${encodeURIComponent(initialAssetID)}/${thumb ? `thumb/${encodeURIComponent(thumb)}` : "content"}${regionQuery}`;
      figure.querySelectorAll("picture source").forEach((source) => source.remove());
    }
    figure.append(menuBtn, dropdownMenu);
  } else {
    marker.append(menuBtn, dropdownMenu);
  }
}
