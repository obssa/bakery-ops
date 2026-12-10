"use client";

import { ArrowRight, ChefHat, ClipboardCheck, Croissant, NotebookPen, Rocket, Search, ShieldCheck, Wallet, Workflow, Wrench, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { GUIDES, guideHref, messageKey, type Guide, type GuideId } from "@/lib/help/guides";
import { useSession } from "@/lib/session";
import { focusRing } from "../styles";

// The Help home (ADR 0034): what Help holds, found by a search over the guides' and their sections' titles. The first-time setup is "Start
// here" for whoever sets a bakery up (the admin, or anyone not signed in yet); the guides of the reader's own role come first and are marked.

const ICONS: Readonly<Record<GuideId, LucideIcon>> = {
  "how-it-works": Workflow,
  setup: Rocket,
  admin: ShieldCheck,
  manager: ClipboardCheck,
  cashier: Wallet,
  waiter: NotebookPen,
  "kitchen-bar": ChefHat,
  bakers: Croissant,
  problems: Wrench,
};

export function HelpHome() {
  const t = useTranslations("help");
  const me = useSession((s) => s.me);
  const roles = me?.user.roles ?? [];
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const titleOf = (guide: Guide) => t(`guides.${messageKey(guide.id)}.title`);
  const sectionTitles = (guide: Guide) => guide.sections.map((section) => t(`${messageKey(guide.id)}.${messageKey(section.id)}.title`));
  const matches = (guide: Guide) => !needle || [titleOf(guide), t(`guides.${messageKey(guide.id)}.summary`), ...sectionTitles(guide)].some((text) => text.toLowerCase().includes(needle));
  const mine = (guide: Guide) => guide.roles.some((role) => roles.includes(role));

  const setup = GUIDES.find((guide) => guide.id === "setup") ?? null;
  const showStart = setup !== null && !needle && (me === null || roles.includes("admin"));
  const list = GUIDES.filter((guide) => matches(guide) && !(showStart && guide.id === "setup")).sort((a, b) => Number(mine(b)) - Number(mine(a)));

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-neutral-900 sm:text-[34px]">{t("home_title")}</h1>
        <p className="max-w-3xl text-[17px] leading-relaxed text-neutral-700">{t("home_intro")}</p>
        <label className="relative block max-w-xl">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-neutral-500" strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search_placeholder")}
            className={`min-h-12 w-full rounded-xl border border-neutral-300 bg-white pl-12 pr-4 text-[16px] text-neutral-900 placeholder:text-neutral-500 ${focusRing}`}
          />
        </label>
      </header>

      {showStart && setup ? (
        <Link
          href={guideHref("setup")}
          className={`flex flex-col gap-4 rounded-2xl border-2 border-brand-200 bg-white p-5 shadow-sm hover:border-brand-500 sm:flex-row sm:items-center sm:p-6 ${focusRing}`}
        >
          <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Rocket className="size-7" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-[13px] font-semibold uppercase tracking-wide text-brand-700">{t("start_here")}</span>
            <span className="block text-[20px] font-bold text-neutral-900">{t("guides.setup.title")}</span>
            <span className="block text-[15px] leading-relaxed text-neutral-700">{t("guides.setup.summary")}</span>
          </span>
          <ArrowRight className="size-6 shrink-0 text-brand-700" strokeWidth={2} aria-hidden="true" />
        </Link>
      ) : null}

      <section aria-labelledby="help-guides" className="space-y-4">
        <h2 id="help-guides" className="text-[20px] font-bold text-neutral-900">
          {t("all_guides")}
        </h2>
        {list.length === 0 ? (
          <p className="text-[15px] text-neutral-600" role="status">
            {t("no_match")}
          </p>
        ) : (
          <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]">
            {list.map((guide) => {
              const Icon = ICONS[guide.id];
              const g = messageKey(guide.id);
              return (
                <li key={guide.id}>
                  <Link
                    href={guideHref(guide.id)}
                    className={`flex h-full flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-5 hover:border-neutral-300 hover:shadow-sm ${focusRing}`}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="inline-flex size-11 items-center justify-center rounded-xl bg-neutral-100 text-neutral-800">
                        <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
                      </span>
                      {mine(guide) ? <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[13px] font-semibold text-brand-700">{t("for_you")}</span> : null}
                    </span>
                    <span className="block text-[18px] font-semibold text-neutral-900">{t(`guides.${g}.title`)}</span>
                    <span className="block flex-1 text-[15px] leading-relaxed text-neutral-700">{t(`guides.${g}.summary`)}</span>
                    <span className="block text-[13px] text-neutral-600">{t("sections_count", { count: guide.sections.length })}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
