"use client";

import { useEffect } from "react";

// Keeps the screen on while `active` (a kitchen or bar display or the production board on a wall tablet, which nobody touches for long
// stretches): the Screen Wake Lock API, taken again whenever the page comes back into view, since the browser lets it go when the tab is
// hidden. Where the API is missing or refused (an old browser, battery saver) nothing happens and the screen sleeps as the device decides.

interface Sentinel {
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
}

interface WakeLockApi {
  request(type: "screen"): Promise<Sentinel>;
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined") return;
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) return;
    let sentinel: Sentinel | null = null;
    let stopped = false;

    async function take() {
      if (stopped || sentinel || document.visibilityState !== "visible") return;
      try {
        const got = await api!.request("screen");
        if (stopped) {
          void got.release();
          return;
        }
        sentinel = got;
        got.addEventListener("release", () => {
          if (sentinel === got) sentinel = null;
        });
      } catch {
        // refused (battery saver, no user gesture yet on some browsers): try again on the next visibility change
      }
    }
    function onVisible() {
      if (document.visibilityState === "visible") void take();
    }

    void take();
    document.addEventListener("visibilitychange", onVisible);
    // some browsers refuse before the first touch: take it on the first one
    document.addEventListener("pointerdown", onVisible, { once: true });
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", onVisible);
      if (sentinel) void sentinel.release();
      sentinel = null;
    };
  }, [active]);
}
