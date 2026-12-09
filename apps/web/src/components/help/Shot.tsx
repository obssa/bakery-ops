"use client";

import { Maximize2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { IconButton, Modal } from "@/components/ui";
import { focusRing } from "../styles";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The size every guide picture is taken at (the tablet on its side, e2e/p6/screens-guide-*.spec.ts), so the page keeps its place while it loads. */
export const SHOT_WIDTH = 1180;
export const SHOT_HEIGHT = 820;

/**
 * A step's picture (ADR 0034): loaded only when it comes near the screen, its size known beforehand so the page never jumps, described by
 * the step's title for a screen reader. A tap opens it at full width in a dialog, to read the small print on a phone.
 */
export function Shot({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  const t = useTranslations("help");
  const [open, setOpen] = useState(false);
  const url = `${BASE}/${src}`;
  return (
    <figure className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`group relative block w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 shadow-sm ${focusRing}`}
        aria-label={t("zoom", { name: alt })}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a static export serves no image optimiser (next.config images.unoptimized) */}
        <img src={url} alt={alt} width={SHOT_WIDTH} height={SHOT_HEIGHT} loading="lazy" decoding="async" className="block h-auto w-full" />
        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[13px] font-semibold text-neutral-800 shadow-sm print:hidden">
          <Maximize2 className="size-3.5" strokeWidth={2} aria-hidden="true" />
          {t("zoom_short")}
        </span>
      </button>
      {caption ? <figcaption className="text-[13px] text-neutral-600">{caption}</figcaption> : null}
      {open ? (
        <Modal label={alt} size="lg" onClose={() => setOpen(false)}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold text-neutral-900">{alt}</p>
            <IconButton label={t("close")} variant="ghost" size="md" onClick={() => setOpen(false)}>
              <X className="size-5" strokeWidth={2} aria-hidden="true" />
            </IconButton>
          </div>
          <div className="overflow-auto rounded-lg border border-neutral-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" width={SHOT_WIDTH} height={SHOT_HEIGHT} className="block h-auto w-full min-w-[640px]" />
          </div>
        </Modal>
      ) : null}
    </figure>
  );
}
