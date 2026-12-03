import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/noto-sans-ethiopic/wght.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { Providers } from "@/components/Providers";
import { routing } from "@/i18n/routing";

// The root layout of every page: /app/en/... and /app/am/... are both generated at build time; any other first
// segment is not a page (dynamicParams = false).
export const dynamicParams = false;

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app" });
  return {
    title: { default: t("name"), template: `%s · ${t("name")}` },
    description: t("tagline"),
    // installed from the browser on a tablet or a phone, the app opens full screen with its own icon (public/manifest.webmanifest)
    manifest: `${BASE}/manifest.webmanifest`,
    icons: { icon: `${BASE}/icons/app.svg`, apple: `${BASE}/icons/apple-touch-icon.png` },
    appleWebApp: { capable: true, title: t("name"), statusBarStyle: "default" },
  };
}

// The window as a phone or a tablet draws it (ADR 0033): the device's own width, under the notch
// and the home bar (viewport-fit=cover; bars and sheets pad themselves with the safe-area utilities, globals.css), and, where the browser
// supports it, the on-screen keyboard shrinks the layout (100dvh) instead of covering the page, so a sheet's button stays above the
// keyboard. The page can always be zoomed: nothing here limits it.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#ffffff",
};

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <AppShell>{children}</AppShell>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
