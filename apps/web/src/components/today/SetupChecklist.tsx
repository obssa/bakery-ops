"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Circle, HelpCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";
import { CanLink } from "@/components/CanLink";
import type { Category, Collection, Device, DiningTable, Item, Locale, Menu, PaymentChannel, ReceiptSettings, ShiftTemplate, Station, User } from "@/lib/api/types";
import type { LocationRow } from "@/lib/api/inventory";
import { guideHref } from "@/lib/help/guides";
import { SETUP_GUIDE_ANCHORS, setupNeeded, setupProgress, setupSteps, type SetupSnapshot, type SetupStep } from "@/lib/setupChecklist";
import { authed, can, useSession } from "@/lib/session";
import { buttonClass, focusRing } from "../styles";

// "Set up your bakery" on the admin's Today (ADR 0034): the setup guide's steps, each ticked from the branch's own data (lib/setupChecklist.ts),
// each linked to the page where it is done. One read gathers every source at once (each may fail alone: its steps stay "check"), read again
// when the window regains focus, so a step done in another tab ticks on coming back. Shown only to whoever sets the branch up (people.manage
// and inventory.adjust: the admin) and only while a step is still to do; a branch that is set up never sees it. Its title row folds it away,
// remembered per branch in this browser.

async function list<T>(path: string, query?: Record<string, string | number>): Promise<T[]> {
  return (await authed<Collection<T>>(path, query ? { query } : {})).data;
}

function settled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

/** Every source of the checklist, read at once; a source that fails is null. */
async function readSnapshot(locale: Locale): Promise<SetupSnapshot> {
  const [stations, places, categories, items, menu, ledger, channels, receipt, tables, people, devices, templates] = await Promise.allSettled([
    list<Station>("/stations"),
    list<LocationRow>("/locations"),
    list<Category>("/categories"),
    list<Item>("/items"),
    authed<Menu>("/menu", { query: { include_unavailable: 1 }, deviceGate: false }),
    list<{ id: number }>("/ledger", { per_page: 1 }),
    list<PaymentChannel>("/payment-channels", { all: 1 }),
    authed<ReceiptSettings>("/receipt-settings"),
    list<DiningTable>("/dining-tables/manage"),
    list<User>("/users"),
    list<Device>("/devices"),
    list<ShiftTemplate>("/shift-templates"),
  ]);
  const named = (row: { name_en: string; name_am: string }) => (locale === "am" ? row.name_am || row.name_en : row.name_en || row.name_am);
  return {
    stations: settled(stations)?.map((s) => ({ id: s.id, code: s.code, name: named(s), tracks_shifts: s.tracks_shifts })) ?? null,
    places: settled(places),
    categories: settled(categories),
    items: settled(items)?.map((item) => ({ ...item, name: named(item) })) ?? null,
    menuItems: settled(menu)?.items.length ?? null,
    anyMovement: settled(ledger) === null ? null : settled(ledger)!.length > 0,
    channels: settled(channels),
    receipt: settled(receipt),
    tables: settled(tables),
    people: settled(people),
    devices: settled(devices),
    templates: settled(templates),
  };
}

/** Whoever sets the branch up: the admin (people and stock on the first day). */
export function useSetsUp(): boolean {
  const me = useSession((s) => s.me);
  return can(me, "people.manage") && can(me, "inventory.adjust");
}

export function useSetupSteps(enabled: boolean) {
  const locale = useLocale() as Locale;
  const signedIn = useSession((s) => s.status === "signed-in");
  const query = useQuery({
    queryKey: ["setup-status", locale],
    queryFn: () => readSnapshot(locale),
    enabled: signedIn && enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const steps = useMemo(() => (query.data ? setupSteps(query.data) : null), [query.data]);
  return { steps, query };
}

/** The card on Today, for the admin of a branch with a step still to do. */
export function SetupChecklist() {
  const setsUp = useSetsUp();
  const { steps } = useSetupSteps(setsUp);
  if (!setsUp || !steps || !setupNeeded(steps)) return null;
  return <SetupCard steps={steps} />;
}

export function SetupCard({ steps, foldable = true }: { steps: readonly SetupStep[]; foldable?: boolean }) {
  const t = useTranslations("setup");
  const id = useId();
  const branch = useSession((s) => s.me?.user.branch_id ?? 0);
  const key = `setup:${branch}`;
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!foldable) return;
    try {
      if (window.localStorage.getItem(key) === "closed") setOpen(false);
    } catch {
      // storage refused: the card stays open
    }
  }, [key, foldable]);
  function toggle() {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(key, next ? "open" : "closed");
    } catch {
      // storage refused: remembered for this page only
    }
  }

  const { done, total } = setupProgress(steps);
  const next = steps.find((step) => step.state === "todo") ?? null;

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-[18px] border border-brand-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
        <div className="min-w-0 space-y-1">
          <h2 id={`${id}-title`} className="text-[17px] font-semibold text-neutral-900">
            {t("title")}
          </h2>
          <p className="text-[14px] text-neutral-600">{t("progress", { done, total })}</p>
        </div>
        {foldable ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={toggle}
            className={`-mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-neutral-700 hover:text-ink-900 ${focusRing}`}
          >
            {open ? t("hide") : t("show")}
            <ChevronDown className={`size-4 ${open ? "rotate-180" : ""}`} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <div className="px-5">
        <div
          className="h-2 overflow-hidden rounded-full bg-neutral-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={t("progress", { done, total })}
        >
          <div className="h-full rounded-full bg-positive-500 transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      </div>
      <div id={id} hidden={!open} className="space-y-4 px-5 pb-5 pt-4">
        <p className="text-[15px] text-neutral-700">
          {t("intro")}{" "}
          <CanLink href={guideHref("setup")} className={`font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800 ${focusRing}`}>
            {t("guide")}
          </CanLink>
        </p>
        <ol className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          {steps.map((step, index) => (
            <StepRow key={step.id} step={step} number={index + 1} next={step === next} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function StepRow({ step, number, next }: { step: SetupStep; number: number; next: boolean }) {
  const t = useTranslations("setup");
  const Icon = step.state === "done" ? CheckCircle2 : step.state === "todo" ? Circle : HelpCircle;
  const tone = step.state === "done" ? "text-positive-600" : step.state === "todo" ? "text-neutral-400" : "text-amber-600";
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${next ? "bg-brand-50/60" : ""}`}>
      <Icon className={`size-6 shrink-0 ${tone}`} strokeWidth={2} aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[15px] font-semibold text-neutral-900">
          <span className="tabular-nums text-neutral-500">{number}. </span>
          {t(`steps.${step.id}.title`)}
          <span className="sr-only">
            {" "}
            ({t(`state.${step.state}`)})
          </span>
        </p>
        <p className="text-[14px] text-neutral-600">{step.state === "done" ? t(`steps.${step.id}.done`) : t(`steps.${step.id}.todo`)}</p>
        {step.missing.length > 0 ? <p className="text-[14px] font-medium text-amber-800">{t("missing", { names: step.missing.slice(0, 6).join(", "), more: Math.max(0, step.missing.length - 6) })}</p> : null}
        {step.state === "unknown" ? <p className="text-[13px] text-neutral-600">{t("unknown")}</p> : null}
      </div>
      <CanLink
        href={guideHref("setup", SETUP_GUIDE_ANCHORS[step.id])}
        aria-label={t("how_named", { step: t(`steps.${step.id}.title`) })}
        className={`inline-flex min-h-11 items-center rounded-lg px-2 text-[14px] font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800 ${focusRing}`}
      >
        {t("how")}
      </CanLink>
      {step.state !== "done" ? (
        <CanLink href={step.href} className={buttonClass({ variant: next ? "primary" : "secondary", size: "md" })}>
          {t(`steps.${step.id}.action`)}
        </CanLink>
      ) : null}
    </li>
  );
}
