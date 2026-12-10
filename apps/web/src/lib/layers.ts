"use client";

import { useEffect, type RefObject } from "react";

// What every layer over the page does on a tablet or a phone (a dialog, a drawer, the admin menu's drawer): the page behind it does not
// scroll while it is open, the keyboard's Tab stays inside it, and a field that takes the focus is brought into view above the on-screen
// keyboard. The layers themselves are in components/ui.tsx (Modal, Drawer) and components/AdminFrame.tsx.

let locks = 0;
let saved: { overflow: string; paddingRight: string } | null = null;

/** While `active`, the page behind does not scroll. Counted, so a dialog opened from a drawer and closed again keeps the drawer's lock. */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    const root = document.documentElement;
    if (locks === 0) {
      saved = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
      // a desktop scrollbar that goes away would shift the page sideways: keep its room
      const bar = window.innerWidth - root.clientWidth;
      root.style.overflow = "hidden";
      if (bar > 0) root.style.paddingRight = `${bar}px`;
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0 && saved) {
        root.style.overflow = saved.overflow;
        root.style.paddingRight = saved.paddingRight;
        saved = null;
      }
    };
  }, [active]);
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(box: HTMLElement): HTMLElement[] {
  return Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

/**
 * While `active`: the focus moves into `box` when it opens (unless a field in it already took it, autoFocus), Tab and Shift+Tab go round
 * inside it, and it goes back where it was when the layer closes.
 */
export function useFocusTrap(box: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const el = box.current;
    if (!active || !el) return;
    const before = document.activeElement as HTMLElement | null;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Tab" || !el) return;
      const list = focusables(el);
      if (list.length === 0) {
        event.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const now = document.activeElement;
      if (event.shiftKey && (now === first || now === el)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && now === last) {
        event.preventDefault();
        first.focus();
      }
    }
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("keydown", onKey);
      if (before && document.contains(before) && typeof before.focus === "function") before.focus({ preventScroll: true });
    };
  }, [box, active]);
}

/**
 * While `active`, on a touch screen: a field in `box` that takes the focus is scrolled to the middle of what is left above the keyboard,
 * once the keyboard has come up (it changes the visual viewport), so the cash field and the button under it are never hidden.
 */
export function useKeyboardReveal(box: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const el = box.current;
    if (!active || !el || typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function onFocus(event: FocusEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || !target.matches("input, textarea, select, [contenteditable='true']")) return;
      clearTimeout(timer);
      timer = setTimeout(() => target.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
    }
    el.addEventListener("focusin", onFocus);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("focusin", onFocus);
    };
  }, [box, active]);
}
