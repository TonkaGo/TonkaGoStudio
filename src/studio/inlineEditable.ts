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
