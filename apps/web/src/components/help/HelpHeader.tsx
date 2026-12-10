"use client";

import { LifeBuoy } from "lucide-react";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { AppMark } from "@/components/AppShell";
import { LanguageSwitcher, LanguageSwitcherWithQuery } from "@/components/LanguageSwitcher";
import { Link } from "@/i18n/navigation";
import { useSession } from "@/lib/session";
import { buttonClass, focusRing } from "../styles";

// The Help pages' own header (ADR 0034): the app's mark and "Help" (the Help home), the language pair, and the way back into Bakery Ops (the
// start page, or the sign-in when no one is signed in on this device). Sticky, clear of a phone's notch, and left out of a printed guide.
export function HelpHeader() {
  const t = useTranslations("help");
  const signedIn = useSession((s) => s.status === "signed-in");
  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 pt-safe backdrop-blur print:hidden">
      <div className="mx-auto flex min-h-16 w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <Link href="/help" className={`inline-flex min-h-11 items-center gap-3 rounded-xl pe-2 ${focusRing}`}>
          <AppMark />
          <span className="flex items-center gap-1.5 text-[17px] font-semibold text-neutral-900">
            <LifeBuoy className="size-5 text-brand-600" strokeWidth={2} aria-hidden="true" />
            {t("title")}
          </span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Suspense fallback={<LanguageSwitcher look="pair" />}>
            <LanguageSwitcherWithQuery look="pair" />
          </Suspense>
          <Link href={signedIn ? "/" : "/login"} className={buttonClass({ variant: "secondary", size: "md" })}>
            {signedIn ? t("open_app") : t("sign_in")}
          </Link>
        </div>
      </div>
    </header>
  );
}
