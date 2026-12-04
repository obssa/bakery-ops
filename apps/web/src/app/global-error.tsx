"use client";

import "./globals.css";
import { useEffect, useState } from "react";
import { CrashReport } from "@/components/CrashReport";
import am from "../../messages/am.json";
import en from "../../messages/en.json";

// When the shell itself fails (its bar, its providers), nothing of it can draw, so this page takes the whole document
// (components/CrashReport.tsx). Its language is read from the address (/app/am/... is Amharic), as the shell's messages are not loaded.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [locale, setLocale] = useState<"en" | "am">("en");
  useEffect(() => {
    if (window.location.pathname.startsWith("/app/am")) setLocale("am");
  }, []);
  const texts = (locale === "am" ? am : en).crash;
  return (
    <html lang={locale}>
      <body className="min-h-dvh bg-ground text-neutral-900 antialiased">
        <CrashReport error={error} startHref={`/app/${locale}/`} texts={texts} />
      </body>
    </html>
  );
}
