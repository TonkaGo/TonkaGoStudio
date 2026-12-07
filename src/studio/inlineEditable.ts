export function attachInlineEditable(
  marker: HTMLElement,
  kind: "input" | "textarea",
  value: string,
  placeholder: string,
  onChange: (value: string) => void,
): void {
  const doc = marker.ownerDocument;
  const container = marker.querySelector<HTMLElement>(
    kind === "input" ? ".tonkago-editable-input" : ".tonkago-editable-textarea",
  ) ?? marker;
  const widget = kind === "input" ? doc.createElement("input") : doc.createElement("textarea");
  if ("rows" in widget) widget.rows = 1;
  widget.value = value;
  widget.placeholder = placeholder;
  widget.setAttribute("aria-label", placeholder);
  widget.className = "tonkago-inline-text";
  container.replaceChildren(widget);

  let measure: HTMLSpanElement | null = null;
  if (kind === "input") {
    measure = doc.createElement("span");
    measure.className = "tonkago-inline-measure";
    measure.setAttribute("aria-hidden", "true");
    container.appendChild(measure);
  }
  const resize = () => {
    if (measure) {
      measure.textContent = widget.value || widget.placeholder || " ";
      widget.style.width = `${Math.ceil(measure.getBoundingClientRect().width) + 2}px`;
    } else {
      widget.style.height = "auto";
      widget.style.height = `${widget.scrollHeight}px`;
    }
  };
  widget.addEventListener("input", () => {
    resize();
    marker.setAttribute("data-tonkago-value", widget.value);
    onChange(widget.value);
  });
  resize();
  if (doc.defaultView?.ResizeObserver) {
    const target = measure ?? widget;
    let width = target.getBoundingClientRect().width;
    const observer = new doc.defaultView.ResizeObserver((entries) => {
      if (!widget.isConnected) {
        observer.disconnect();
        return;
      }
      const nextWidth = entries[0]?.contentRect.width;
      if (nextWidth !== undefined && nextWidth !== width) {
        width = nextWidth;
        resize();
      }
    });
    observer.observe(target);
  }
}

export function attachInlineLink(
  marker: HTMLElement,
  onChange: (value: { label: string; target: string }) => void,
  selectInternalLink: (onPick: (url: string) => void) => void,
): void {
  const doc = marker.ownerDocument;
  const link = marker.querySelector<HTMLAnchorElement>("a");
  if (!link) throw new Error("Link-Editable enthält keinen Link.");

  const wrapsContent = marker.getAttribute("data-tonkago-wrap") === "1";
  link.classList.add("tonkago-inline-link-label");
  if (wrapsContent) {
    marker.classList.add("tonkago-inline-link-wrapped");
    link.setAttribute("aria-label", "Link-Ziel bearbeiten");
  } else {
    link.contentEditable = "plaintext-only";
    link.setAttribute("role", "textbox");
    link.setAttribute("aria-label", "Link-Beschriftung");
    link.setAttribute("aria-multiline", "false");
    link.setAttribute("data-placeholder", "Beschriftung");
  }
  link.addEventListener("click", (event) => event.preventDefault());
  if (!wrapsContent) {
    link.addEventListener("keydown", (event) => {
      if (event.key === "Enter") event.preventDefault();
    });
    link.addEventListener("paste", (event) => {
      if (!event.clipboardData) return;
      event.preventDefault();
      const text = event.clipboardData.getData("text/plain").replace(/[\r\n]+/g, " ");
      if (!doc.execCommand("insertText", false, text)) {
        throw new Error("Link-Beschriftung konnte nicht eingefügt werden.");
      }
    });
  }

  const controls = doc.createElement("span");
  controls.className = "tonkago-inline-link-controls";
  const target = doc.createElement("input");
  target.value = marker.getAttribute("data-tonkago-target") ?? "";
  target.placeholder = "Link-Ziel";
  target.setAttribute("aria-label", "Link-Ziel");
  const choose = doc.createElement("button");
  choose.type = "button";
  choose.textContent = "Internes Ziel auswählen";
  controls.append(target, choose);
  marker.appendChild(controls);
  marker.classList.add("tonkago-inline-link");
  if (wrapsContent) {
    link.addEventListener("keydown", (event) => {
      if (event.target === link && event.key === "Tab" && !event.shiftKey) {
        event.preventDefault();
        target.focus();
      }
    });
    choose.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || event.shiftKey) return;
      const nested = link.querySelector<HTMLElement>("[tabindex='0'], input, textarea, select, button, a[href]");
      if (nested) {
        event.preventDefault();
        nested.focus();
      }
    });
  }

  const update = () => {
    const label = wrapsContent ? marker.getAttribute("data-tonkago-value") ?? "" : link.textContent ?? "";
    marker.setAttribute("data-tonkago-value", label);
    marker.setAttribute("data-tonkago-target", target.value);
    onChange({ label, target: target.value });
  };
  if (!wrapsContent) link.addEventListener("input", update);
  target.addEventListener("input", update);
  choose.addEventListener("click", () => selectInternalLink((url) => {
    target.value = url;
    update();
  }));
}
