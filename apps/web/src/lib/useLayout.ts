"use client";

import { useSyncExternalStore } from "react";

// The device tier the window is in now (ADR 0033; the breakpoints `tab:`, `lg:` and `desk:` in
// globals.css draw the same tiers in CSS):
//   phone            under 600 px
//   tabletPortrait   600 to 1023 px (a tablet held upright)
//   tabletLandscape  1024 to 1365 px (a tablet on its side)
//   desktop          1366 px and up
// The layout itself is drawn in CSS, so nothing flashes before hydration; this hook only decides behaviour (a sheet or a side panel, one
// lane or three). Before hydration, and where matchMedia is missing, it answers "phone".

export type Layout = "phone" | "tabletPortrait" | "tabletLandscape" | "desktop";

export const LAYOUT_QUERIES = {
  tablet: "(min-width: 600px)",
  landscape: "(min-width: 1024px)",
  desktop: "(min-width: 1366px)",
} as const;

/** The tier of a window `width` px wide (the same edges as the media queries). */
export function layoutOf(width: number): Layout {
  if (width >= 1366) return "desktop";
  if (width >= 1024) return "tabletLandscape";
  if (width >= 600) return "tabletPortrait";
  return "phone";
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const lists = Object.values(LAYOUT_QUERIES).map((q) => window.matchMedia(q));
  for (const list of lists) list.addEventListener("change", onChange);
  return () => {
    for (const list of lists) list.removeEventListener("change", onChange);
  };
}

function snapshot(): Layout {
  if (typeof window === "undefined" || !window.matchMedia) return "phone";
  if (window.matchMedia(LAYOUT_QUERIES.desktop).matches) return "desktop";
  if (window.matchMedia(LAYOUT_QUERIES.landscape).matches) return "tabletLandscape";
  if (window.matchMedia(LAYOUT_QUERIES.tablet).matches) return "tabletPortrait";
  return "phone";
}

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, snapshot, () => "phone");
}

/** Whether the screen is touched rather than pointed at (a tablet or a phone), for touch-only choices such as "Full screen". */
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const list = window.matchMedia("(pointer: coarse)");
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => (typeof window !== "undefined" && !!window.matchMedia ? window.matchMedia("(pointer: coarse)").matches : false),
    () => false,
  );
}
