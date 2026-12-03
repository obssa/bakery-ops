"use client";

import { Maximize, Minimize } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useCoarsePointer } from "@/lib/useLayout";
import { ICON_STROKE } from "./icons";
import { buttonClass } from "./styles";

// "Full screen" in the person's menu (the station top bar's and the admin sidebar's), on a touch screen whose browser can do it (a tablet;
// not an iPhone, whose Safari cannot): the app takes the whole screen, the browser's bars hidden, until the person leaves it or presses
// the device's back. An app installed from the browser (public/manifest.webmanifest) already opens without the bars.

export function FullScreenToggle({ onDone }: { onDone?: () => void }) {
  const t = useTranslations("shell");
  const coarse = useCoarsePointer();
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    setCan(typeof document !== "undefined" && document.fullscreenEnabled === true);
    function onChange() {
      setOn(Boolean(document.fullscreenElement));
    }
    onChange();
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  if (!coarse || !can) return null;
  const Icon = on ? Minimize : Maximize;
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
        } catch {
          // refused (not from a tap, or the browser's own policy): nothing changes
        }
        onDone?.();
      }}
      className={`${buttonClass({ variant: "secondary", size: "md" })} w-full`}
    >
      <Icon className="size-[18px]" strokeWidth={ICON_STROKE} aria-hidden="true" />
      {on ? t("leave_full_screen") : t("full_screen")}
    </button>
  );
}
