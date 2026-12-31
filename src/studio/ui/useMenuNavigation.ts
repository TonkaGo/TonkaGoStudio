import { useEffect, useRef, type RefObject } from "react";

const menuSelector = '[role="menu"]';

// The last way the user operated the page, also inside other components.
let lastInput: "keyboard" | "pointer" = "pointer";
if (typeof document !== "undefined") {
  document.addEventListener("keydown", () => { lastInput = "keyboard"; }, true);
  document.addEventListener("pointerdown", () => { lastInput = "pointer"; }, true);
}

function entries(menu: HTMLElement) {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:enabled'))
    .filter(button => button.closest(menuSelector) === menu && button.getClientRects().length);
}

// A menu level owns only its direct actions. Nested menus use the same
// keyboard rules even when their buttons sit inside group wrappers.
export function useMenuNavigation(root: RefObject<HTMLElement>, open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const host = root.current;
    if (!open || !host) return;
    const menu = host.matches(menuSelector) ? host : host.querySelector<HTMLElement>(menuSelector);
    if (!menu) return;
    const trigger = host === menu ? document.activeElement : host.querySelector("button");
    const previousTabIndex = menu.getAttribute("tabindex");
    const restore = () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
    const outside = (event: PointerEvent) => {
      if (!host.contains(event.target as Node)) latest.current();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const level = target.closest<HTMLElement>(menuSelector) ?? menu;
      const buttons = entries(level);
      const index = buttons.findIndex(button => button === target);
      const current = buttons[index];
      const stop = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (event.key === "Tab") {
        restore();
        latest.current();
        return;
      }
      if (event.key === "Escape" || event.key === "ArrowLeft") {
        stop();
        if (level !== menu && level.previousElementSibling instanceof HTMLButtonElement) {
          const parent = level.previousElementSibling;
          parent.focus();
          if (parent.getAttribute("aria-expanded") === "true") parent.click();
        } else if (event.key === "Escape") {
          restore();
          latest.current();
        }
        return;
      }
      if (!buttons.length) return;
      if (current?.getAttribute("aria-haspopup") === "menu" && ["ArrowRight", "Enter", " "].includes(event.key)) {
        stop();
        if (current.getAttribute("aria-expanded") !== "true") current.click();
        requestAnimationFrame(() => {
          const child = current.nextElementSibling;
          if (child instanceof HTMLElement && document.activeElement === current) entries(child)[0]?.focus();
        });
        return;
      }
      let next: number;
      switch (event.key) {
        case "Home": next = 0; break;
        case "End": next = buttons.length - 1; break;
        case "ArrowUp": next = index <= 0 ? buttons.length - 1 : index - 1; break;
        case "ArrowDown": next = (index + 1) % buttons.length; break;
        default: return;
      }
      stop();
      buttons[next].focus();
    };
    menu.dataset.studioMenu = "";
    menu.tabIndex = -1;
    // Opened by keyboard, the first entry is selected. Opened with the mouse
    // nothing is: the arrow keys start at the first entry.
    ((lastInput === "keyboard" && entries(menu)[0]) || menu).focus({ preventScroll: true });
    document.addEventListener("pointerdown", outside);
    host.addEventListener("keydown", keydown);
    return () => {
      delete menu.dataset.studioMenu;
      if (previousTabIndex === null) menu.removeAttribute("tabindex");
      else menu.setAttribute("tabindex", previousTabIndex);
      document.removeEventListener("pointerdown", outside);
      host.removeEventListener("keydown", keydown);
    };
  }, [open, root]);
}
