import { createRoot } from "react-dom/client";

import { StudioSelect } from "./ui/StudioSelect";

// Shows a native select of a bundle page as the select of the Studio. The
// original stays in the page: it owns the value, the options, the validation
// and the listeners of the bundle, and it is the fallback without this script.
export function enhanceSelect(source: HTMLSelectElement, label: string) {
  const mount = document.createElement("span");
  mount.className = "studio-select-mount";
  source.after(mount);
  source.hidden = true;
  const root = createRoot(mount);
  const trigger = () => mount.querySelector<HTMLButtonElement>(".studio-select-trigger");
  let error = "";

  const choose = (value: string) => {
    if (source.disabled || value === source.value) return;
    source.value = value;
    source.dispatchEvent(new Event("input", { bubbles: true }));
    source.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const render = () => root.render(
    <>
      <StudioSelect
        ariaLabel={label}
        value={source.value}
        options={Array.from(source.options, option => ({
          value: option.value, label: option.label, disabled: option.disabled,
        }))}
        disabled={source.disabled}
        required={source.required}
        searchable={source.options.length > 10}
        onChange={choose}
      />
      {error && <small className="studio-field-error" role="alert">{error}</small>}
    </>,
  );
  const refresh = () => {
    if (source.validity.valid) error = "";
    render();
  };

  // Assigning a value in a script fires no event and changes no attribute.
  for (const name of ["value", "selectedIndex"] as const) {
    const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, name)!;
    Object.defineProperty(source, name, {
      configurable: true,
      get: () => native.get!.call(source),
      set: next => { native.set!.call(source, next); refresh(); },
    });
  }
  source.focus = options => trigger()?.focus(options);
  source.labels?.forEach(element => element.addEventListener("click", event => {
    if (!mount.contains(event.target as Node)) source.focus();
  }));
  source.addEventListener("change", refresh);
  source.form?.addEventListener("reset", () => queueMicrotask(refresh));
  // The browser cannot point at a hidden control, so the message stands here.
  source.addEventListener("invalid", event => {
    event.preventDefault();
    error = source.validationMessage;
    render();
    if (source.form?.querySelector(":invalid") === source) source.focus();
  });
  new MutationObserver(refresh).observe(source, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["selected", "disabled", "label", "value", "required"],
  });
  refresh();
}

/** Text of the label of a control, without options and hints inside it. */
export function controlLabel(source: HTMLSelectElement | HTMLInputElement): string {
  const label = source.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
  label?.querySelectorAll("select, small, .hint").forEach(element => element.remove());
  return label?.textContent?.trim().replace(/\s+/g, " ") || source.getAttribute("aria-label") || "";
}
