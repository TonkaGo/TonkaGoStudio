import { createRoot } from "react-dom/client";

import { FileInput } from "./ui/FileInput";
import { controlLabel } from "./pluginSelect";

// Shows a native file input of a bundle page as the file field of the Studio.
// The original keeps the file and the listeners of the bundle. data-max-bytes
// is the limit of the server, so a file that is too large is refused at once.
export function enhanceFileInput(source: HTMLInputElement) {
  const mount = document.createElement("div");
  source.after(mount);
  source.hidden = true;
  const root = createRoot(mount);
  const label = controlLabel(source);
  let error = "";

  const choose = (file: File | null) => {
    const files = new DataTransfer();
    if (file) files.items.add(file);
    source.files = files.files;
    source.dispatchEvent(new Event("input", { bubbles: true }));
    source.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const render = () => root.render(<FileInput
    file={source.files?.[0] ?? null}
    accept={source.accept}
    maxBytes={Number(source.dataset.maxBytes) || undefined}
    disabled={source.disabled}
    ariaLabel={label}
    error={error}
    onChange={choose}
  />);
  const refresh = () => {
    if (source.validity.valid) error = "";
    render();
  };
  source.addEventListener("change", refresh);
  source.form?.addEventListener("reset", () => queueMicrotask(refresh));
  source.addEventListener("invalid", event => {
    event.preventDefault();
    error = source.validationMessage;
    render();
  });
  new MutationObserver(refresh).observe(source, { attributes: true, attributeFilter: ["disabled", "accept", "data-max-bytes"] });
  refresh();
}

/** A file dropped beside the field must not replace the page. */
export function keepPageOnFileDrop() {
  for (const type of ["dragover", "drop"] as const) {
    document.addEventListener(type, event => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    });
  }
}
