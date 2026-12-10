"use client";

import { LifeBuoy } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonClass, focusRing } from "../styles";

// The way to Help (ADR 0034), in each place a person looks for it: `menu`, a full-width button in the person's menu (the station bar's and
// the admin sidebar's); `row`, a line at the foot of the admin sidebar; `rail`, an icon with its short name on the tablet's rail; `text`,
// a link in a sentence (the sign-in page, the start page). Help opens for anyone, so the link is never hidden.
export function HelpLink({ look, href = "/help", onFollow }: { look: "menu" | "row" | "rail" | "text"; href?: string; onFollow?: () => void }) {
  const t = useTranslations("help");
  if (look === "menu")
    return (
      <Link href={href} onClick={onFollow} className={`${buttonClass({ variant: "secondary", size: "md" })} w-full`}>
        <LifeBuoy className="size-[18px]" strokeWidth={2} aria-hidden="true" />
        {t("link")}
      </Link>
    );
  if (look === "rail")
    return (
      <Link
        href={href}
        className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center text-[11px] font-semibold leading-tight text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 ${focusRing}`}
      >
        <LifeBuoy className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
        {t("title")}
      </Link>
    );
  if (look === "row")
    return (
      <Link href={href} onClick={onFollow} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 ${focusRing}`}>
        <LifeBuoy className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
        {t("link")}
      </Link>
    );
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center gap-1.5 rounded-md font-semibold text-brand-700 hover:underline ${focusRing}`}>
      <LifeBuoy className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      {t("link")}
    </Link>
  );
}
