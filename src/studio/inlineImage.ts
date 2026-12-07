export function isImageDrag(event: DragEvent): boolean {
  const data = event.dataTransfer;
  if (!data || !data.types.includes("text/tonkago-asset")) return false;
  const mime = data.getData("text/tonkago-asset-mime");
  return mime === "" || mime.startsWith("image/");
}

export function attachInlineImage(
  marker: HTMLElement,
  onChange: (data: Record<string, unknown>) => void,
): void {
  const doc = marker.ownerDocument;
  const thumbnail = marker.getAttribute("data-tonkago-thumbnail") ?? "";
  const parsed: unknown = JSON.parse(marker.getAttribute("data-tonkago-data") ?? "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Ungültige Bild-Editable-Daten.");
  }
  let data: Record<string, unknown> = { ...parsed };
  let figure = marker.querySelector<HTMLElement>("figure.tonkago-editable-image");
  if (!figure) {
    figure = doc.createElement("figure");
    figure.className = "tonkago-editable-image";
    marker.appendChild(figure);
  }
  const imageArea = figure;
  imageArea.classList.add("tonkago-inline-image");
  imageArea.tabIndex = 0;
  imageArea.setAttribute("role", "group");
  imageArea.setAttribute("aria-label", marker.getAttribute("data-tonkago-hint") || "Bild bearbeiten");

  let image = imageArea.querySelector<HTMLImageElement>("img");
  let placeholder: HTMLElement | null = null;
  if (!image) {
    placeholder = doc.createElement("span");
    placeholder.className = "tonkago-inline-image-placeholder";
    placeholder.textContent = marker.getAttribute("data-tonkago-hint") || "Bild hierher ziehen";
    imageArea.appendChild(placeholder);
  }

  const controls = doc.createElement("span");
  controls.className = "tonkago-inline-image-controls";
  if (marker.closest("a")) {
    controls.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
  const fields: [string, string][] = [
    ["alt", "Alternativtext"],
    ["title", "Titel"],
  ];
  for (const [field, label] of fields) {
    const input = doc.createElement("input");
    input.value = String(data[field] ?? "");
    input.placeholder = label;
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      data = { ...data, [field]: input.value };
      if (image && field === "alt") image.alt = input.value || String(data.caption ?? "");
      if (image && field === "title") image.title = input.value;
      onChange(data);
    });
    controls.appendChild(input);
  }
  imageArea.appendChild(controls);
  imageArea.addEventListener("dragover", (event) => {
    if (isImageDrag(event)) {
      event.preventDefault();
      imageArea.classList.add("tonkago-inline-image-dragover");
    }
  });
  imageArea.addEventListener("dragleave", () => imageArea.classList.remove("tonkago-inline-image-dragover"));
  imageArea.addEventListener("drop", (event) => {
    imageArea.classList.remove("tonkago-inline-image-dragover");
    if (!isImageDrag(event)) return;
    event.preventDefault();
    const id = Number(event.dataTransfer?.getData("text/tonkago-asset"));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    data = { ...data, asset_id: String(id) };
    marker.setAttribute("data-tonkago-value", String(id));
    if (!image) {
      image = doc.createElement("img");
      image.style.maxWidth = "100%";
      imageArea.insertBefore(image, imageArea.querySelector("figcaption") ?? controls);
      placeholder?.remove();
      placeholder = null;
    }
    const assetURL = `/admin/api/v1/assets/${id}`;
    image.src = thumbnail ? `${assetURL}/thumb/${encodeURIComponent(thumbnail)}` : `${assetURL}/content`;
    image.alt = String(data.alt || data.caption || "");
    image.title = String(data.title ?? "");
    onChange(data);
    imageArea.focus();
  });
}
