"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { CanLink } from "@/components/CanLink";
import { buttonClass } from "../styles";

/** A step's way to the page it is done on: shown only to someone signed in who may open that page (CanLink, lib/access.ts). */
export function OpenPage({ href }: { href: string }) {
  const t = useTranslations("help");
  return (
    <p className="print:hidden">
      <CanLink href={href} className={buttonClass({ variant: "secondary", size: "md" })}>
        <ExternalLink className="size-[18px]" strokeWidth={2} aria-hidden="true" />
        {t("open_page")}
      </CanLink>
    </p>
  );
}
