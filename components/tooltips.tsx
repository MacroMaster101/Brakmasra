"use client";

import { useEffect, useRef } from "react";
import { needsTip, tipPosition } from "@/lib/tooltip";

const CONTROLS = ":is(a, button)[aria-label], [data-tip]";
const DELAY = 350;

/**
 * One tooltip for every icon-only control in the store, using the name screen readers already get.
 * It shows for a mouse or keyboard focus, never for touch, and sits in the top layer so dialogs cannot cover it.
 */
export function Tooltips() {
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = tip.current;
    if (!element || typeof element.showPopover !== "function") return;
    let timer = 0;
    let current: HTMLElement | null = null;

    const hide = () => {
      window.clearTimeout(timer);
      current = null;
      if (element.matches(":popover-open")) element.hidePopover();
    };
    const find = (target: EventTarget | null) => {
      const control = target instanceof Element ? target.closest<HTMLElement>(CONTROLS) : null;
      // Some controls bring their own: the music button, and staff screens that use the browser's.
      if (!control || control.title || control.closest(".music-toggle")) return null;
      return control.dataset.tip || needsTip(control.innerText, control.querySelector("svg") !== null) ? control : null;
    };
    const show = (control: HTMLElement) => {
      const text = control.dataset.tip || control.getAttribute("aria-label");
      if (!text || !control.isConnected) return;
      element.textContent = text;
      element.showPopover();
      const { left, top } = tipPosition(control.getBoundingClientRect(), element.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight });
      element.style.setProperty("--tip-x", `${left}px`);
      element.style.setProperty("--tip-y", `${top}px`);
    };
    // Opening the menu moves focus to a button that is still sliding in, so wait for it to stop.
    const settle = (control: HTMLElement) => {
      const from = control.getBoundingClientRect().left;
      timer = window.setTimeout(() => {
        if (control.getBoundingClientRect().left === from) show(control);
        else settle(control);
      }, 60);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const control = find(event.target);
      if (control === current) return;
      hide();
      if (!control) return;
      current = control;
      timer = window.setTimeout(() => show(control), DELAY);
    };
    const focus = (event: FocusEvent) => {
      const control = find(event.target);
      if (!control || !control.matches(":focus-visible")) return;
      hide();
      current = control;
      timer = window.setTimeout(() => settle(control), DELAY);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };

    document.addEventListener("pointerover", over);
    document.documentElement.addEventListener("pointerleave", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      hide();
      document.removeEventListener("pointerover", over);
      document.documentElement.removeEventListener("pointerleave", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);

  return <div ref={tip} className="tip" popover="manual" aria-hidden="true" />;
}
