"use client";

import { useLocale, useTranslations } from "next-intl";
import { CrashReport } from "@/components/CrashReport";

// A screen inside the shell that fails shows what failed, with Reload, under the shell's own bar (components/CrashReport.tsx).
export default function ScreenError({ error }: { error: Error & { digest?: string } }) {
  const t = useTranslations("crash");
  const locale = useLocale();
  return (
    <CrashReport
      error={error}
      startHref={`/app/${locale}/`}
      texts={{ title: t("title"), body: t("body"), reload: t("reload"), start: t("start"), details: t("details") }}
    />
  );
}
