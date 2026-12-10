"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

// What a screen shows when it fails (app/[locale]/error.tsx inside the shell, app/global-error.tsx when the shell itself fails), in
// place of the framework's bare "Application error" line (Ramin, 2026-12-04: a phone showed only that, and a phone has no console to
// read). It says nothing saved is lost (orders waiting to be sent stay in the device's outbox), offers Reload, and shows what failed in
// one block a photo can carry to whoever fixes it: the error's name and message, the page, and the first lines of where it was thrown.
//
// Reload first lets a newer version of the app take over when one is waiting (the service worker's SKIP_WAITING, as the update banner
// does in components/ServiceWorker.tsx), so a device that kept an old copy loads the current one.

export interface CrashTexts {
  title: string;
  body: string;
  reload: string;
  start: string;
  details: string;
}

/** The lines a photo of the screen should carry: what failed, where, and the first frames of the stack. */
export function crashDetails(error: Error & { digest?: string }, page: string): string {
  const head = `${error.name || "Error"}: ${error.message || "(no message)"}`;
  const frames = (error.stack ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at ") || line.includes("@"))
    .slice(0, 4);
  return [head, `page: ${page}`, ...(error.digest ? [`digest: ${error.digest}`] : []), ...frames].join("\n");
}

async function reloadCurrent(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    registration?.waiting?.postMessage({ type: "SKIP_WAITING" });
  } catch {
    // no service worker here: a plain reload
  }
  window.location.reload();
}

export function CrashReport({ error, texts, startHref }: { error: Error & { digest?: string }; texts: CrashTexts; startHref: string }) {
  const [page, setPage] = useState("");
  useEffect(() => {
    setPage(window.location.pathname + window.location.search);
    // the console keeps the whole error for a desktop browser's tools
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-12">
      <h1 className="text-2xl font-semibold text-neutral-900">{texts.title}</h1>
      <p className="text-base text-neutral-600">{texts.body}</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void reloadCurrent()}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-ink-900 px-5 text-base font-semibold text-white active:opacity-90"
        >
          <RotateCcw className="size-[18px]" strokeWidth={2} aria-hidden="true" />
          {texts.reload}
        </button>
        <a href={startHref} className="inline-flex min-h-12 items-center rounded-xl border border-neutral-300 bg-white px-5 text-base font-semibold text-neutral-900">
          {texts.start}
        </a>
      </div>
      <section aria-label={texts.details} className="rounded-xl border border-neutral-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold text-neutral-600">{texts.details}</h2>
        <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-snug text-neutral-900">{crashDetails(error, page)}</pre>
      </section>
    </main>
  );
}
