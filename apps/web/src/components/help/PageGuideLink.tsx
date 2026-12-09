"use client";

import { BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { guideHref } from "@/lib/help/guides";
import { pageGuide } from "@/lib/help/pageGuides";
import { focusRing } from "../styles";

// "Guide for this page" beside a page's title (ADR 0034): it opens the part of a guide that explains the page (lib/help/pageGuides.ts),
// and shows nothing on a page that has none.
export function PageGuideLink() {
  const t = useTranslations("help");
  const part = pageGuide(usePathname());
  if (!part) return null;
  return (
    <span className="self-center">
      <Link
        href={guideHref(part.guide, part.anchor)}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-[15px] font-semibold text-brand-700 hover:underline ${focusRing}`}
      >
        <BookOpen className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        {t("page_guide")}
      </Link>
    </span>
  );
}
