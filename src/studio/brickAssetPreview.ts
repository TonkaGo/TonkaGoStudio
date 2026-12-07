export function updateBrickAssetPreview(brick: HTMLElement, field: string, id: string): void {
  const marked = Array.from(brick.querySelectorAll<HTMLImageElement>("img[data-tonkago-brick-asset]"))
    .filter((image) => image.getAttribute("data-tonkago-brick-asset") === field);
  const allImages = Array.from(brick.querySelectorAll<HTMLImageElement>("img"));
  const image = marked.length === 1 ? marked[0]
    : marked.length === 0 && allImages.length === 1 && !allImages[0].hasAttribute("data-tonkago-brick-asset") ? allImages[0]
    : null;
  const ambiguous = marked.length > 1 || (!image && allImages.length > 0) || !!image?.closest("picture") || !!image?.hasAttribute("srcset");
  if (ambiguous) {
    let notice = brick.querySelector<HTMLElement>("[data-tonkago-asset-preview-notice]");
    if (!notice) {
      notice = brick.ownerDocument.createElement("p");
      notice.setAttribute("data-tonkago-asset-preview-notice", "1");
      notice.setAttribute("role", "status");
      notice.textContent = "Bild geändert; die Vorschau wird nach dem manuellen Speichern aktualisiert.";
      brick.appendChild(notice);
    }
    return;
  }
  const display = image ?? brick.ownerDocument.createElement("img");
  if (!image) {
    display.alt = "";
    display.style.maxWidth = "100%";
    const controls = brick.querySelector(".tonkago-brick-controls");
    if (controls?.nextSibling) brick.insertBefore(display, controls.nextSibling);
    else brick.prepend(display);
  }
  display.src = `/admin/api/v1/assets/${encodeURIComponent(id)}/content`;
  brick.querySelectorAll<HTMLElement>("[data-tonkago-brick-empty]").forEach((element) => {
    if (element.getAttribute("data-tonkago-brick-empty") === field) element.remove();
  });
  brick.querySelector("[data-tonkago-asset-preview-notice]")?.remove();
}

export function updateBrickImageAlt(brick: HTMLElement, field: string, value: string): void {
  brick.querySelectorAll<HTMLImageElement>("img[data-tonkago-brick-alt]").forEach((image) => {
    if (image.getAttribute("data-tonkago-brick-alt") === field) image.alt = value;
  });
}
