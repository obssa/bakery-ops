import { AlertTriangle, ArrowLeft, ArrowRight, ChevronRight, Lightbulb } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { guideHref, messageKey, neighbours, shotPath, type Guide, type GuideSection, type GuideStep } from "@/lib/help/guides";
import { focusRing } from "../styles";
import { OpenPage } from "./OpenPage";
import { RolesTable } from "./RolesTable";
import { Shot } from "./Shot";

// One guide of the in-app Help (ADR 0034), drawn on the server into the static page (so it reads offline once cached, and prints): the
// title and who it is for, the contents (a column beside the text from 1024 px, a fold above it below), then each section with its numbered
// steps. A step is its title, its words, its points, a Tip or Careful box, its picture and the way to the page it is done on. At the foot,
// the guides before and after it.

/** The tags a guide's text may carry: <b> for weight, <ui> for a label exactly as the screen shows it. */
export const RICH = {
  b: (chunks: ReactNode) => <strong className="font-semibold text-neutral-900">{chunks}</strong>,
  // a control's name may be a whole sentence (a message on the screen): it wraps like the text around it, its frame drawn on each line
  ui: (chunks: ReactNode) => (
    <span className="rounded-md border border-neutral-200 bg-neutral-50 box-decoration-clone px-1.5 py-px text-[0.95em] font-semibold text-neutral-900 [overflow-wrap:anywhere]">
      {chunks}
    </span>
  ),
};

export function GuideView({ guide }: { guide: Guide }) {
  const t = useTranslations("help");
  const g = messageKey(guide.id);
  const { previous, next } = neighbours(guide.id);
  return (
    <article className="space-y-8">
      <nav aria-label={t("breadcrumb")} className="text-[14px] text-neutral-600 print:hidden">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/help" className={`rounded-md font-semibold text-brand-700 hover:underline ${focusRing}`}>
              {t("title")}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-4" strokeWidth={2} />
          </li>
          <li aria-current="page">{t(`guides.${g}.title`)}</li>
        </ol>
      </nav>
      <header className="space-y-3">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-neutral-900 sm:text-[34px]">{t(`guides.${g}.title`)}</h1>
        <p className="max-w-3xl text-[17px] leading-relaxed text-neutral-700">{t(`guides.${g}.summary`)}</p>
        <p className="text-[14px] font-medium text-neutral-600">{t(`guides.${g}.for`)}</p>
      </header>
      <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <Contents guide={guide} />
        <div className="min-w-0 space-y-12">
          {guide.sections.map((section) => (
            <SectionView key={section.id} guide={guide} section={section} />
          ))}
        </div>
      </div>
      <nav aria-label={t("more_guides")} className="grid gap-3 border-t border-neutral-200 pt-6 sm:grid-cols-2 print:hidden">
        {previous ? (
          <Link href={guideHref(previous.id)} className={`flex min-h-16 items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 hover:border-neutral-300 ${focusRing}`}>
            <ArrowLeft className="size-5 shrink-0 text-neutral-500" strokeWidth={2} aria-hidden="true" />
            <span>
              <span className="block text-[13px] text-neutral-600">{t("previous")}</span>
              <span className="block font-semibold text-neutral-900">{t(`guides.${messageKey(previous.id)}.title`)}</span>
            </span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={guideHref(next.id)} className={`flex min-h-16 items-center justify-end gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-right hover:border-neutral-300 ${focusRing}`}>
            <span>
              <span className="block text-[13px] text-neutral-600">{t("next")}</span>
              <span className="block font-semibold text-neutral-900">{t(`guides.${messageKey(next.id)}.title`)}</span>
            </span>
            <ArrowRight className="size-5 shrink-0 text-neutral-500" strokeWidth={2} aria-hidden="true" />
          </Link>
        ) : null}
      </nav>
    </article>
  );
}

function Contents({ guide }: { guide: Guide }) {
  const t = useTranslations("help");
  const g = messageKey(guide.id);
  const list = (
    <ol className="space-y-1">
      {guide.sections.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className={`flex min-h-11 items-center gap-2 rounded-lg px-2 text-[15px] text-neutral-700 hover:bg-white hover:text-neutral-900 ${focusRing}`}>
            <span className="w-5 shrink-0 text-right tabular-nums text-neutral-500">{index + 1}</span>
            <span>{t(`${g}.${messageKey(section.id)}.title`)}</span>
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <nav aria-label={t("contents")} className="print:hidden">
      <details className="rounded-xl border border-neutral-200 bg-white p-3 lg:hidden">
        <summary className={`flex min-h-11 cursor-pointer items-center px-1 text-[15px] font-semibold text-neutral-900 ${focusRing}`}>{t("contents")}</summary>
        <div className="mt-2">{list}</div>
      </details>
      <div className="sticky top-24 hidden lg:block">
        <p className="mb-2 px-2 text-[13px] font-semibold uppercase tracking-wide text-neutral-500">{t("contents")}</p>
        {list}
      </div>
    </nav>
  );
}

function SectionView({ guide, section }: { guide: Guide; section: GuideSection }) {
  const t = useTranslations("help");
  const key = `${messageKey(guide.id)}.${messageKey(section.id)}`;
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className="scroll-mt-24 space-y-5">
      <div className="space-y-2">
        <h2 id={`${section.id}-title`} className="text-[22px] font-bold tracking-tight text-neutral-900">
          {t(`${key}.title`)}
        </h2>
        {section.intro ? <p className="max-w-3xl text-[16px] leading-relaxed text-neutral-700">{t.rich(`${key}.intro`, RICH)}</p> : null}
      </div>
      {section.special === "roles" ? <RolesTable /> : null}
      {section.steps.length > 0 ? (
        <ol className="space-y-5">
          {section.steps.map((step, index) => (
            <StepView key={step.id} guide={guide} section={section} step={step} number={index + 1} />
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function StepView({ guide, section, step, number }: { guide: Guide; section: GuideSection; step: GuideStep; number: number }) {
  const t = useTranslations("help");
  const locale = useLocale();
  const key = `${messageKey(guide.id)}.${messageKey(section.id)}.${messageKey(step.id)}`;
  const title = t(`${key}.title`);
  const points = Array.from({ length: step.points ?? 0 }, (_, i) => i + 1);
  return (
    <li id={`${section.id}-${step.id}`} className="scroll-mt-24 rounded-2xl border border-neutral-200 bg-white p-4 sm:p-6 print:break-inside-avoid">
      <div className="flex gap-4">
        <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[15px] font-bold text-white">
          {number}
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <h3 className="pt-0.5 text-[18px] font-semibold leading-snug text-neutral-900">{title}</h3>
          <p className="text-[16px] leading-relaxed text-neutral-700">{t.rich(`${key}.body`, RICH)}</p>
          {points.length > 0 ? (
            <ul className="list-disc space-y-1.5 ps-5 text-[16px] leading-relaxed text-neutral-700 marker:text-neutral-400">
              {points.map((n) => (
                <li key={n}>{t.rich(`${key}.p${n}`, RICH)}</li>
              ))}
            </ul>
          ) : null}
          {step.tip ? (
            <Callout kind="tip" label={t("tip")}>
              {t.rich(`${key}.tip`, RICH)}
            </Callout>
          ) : null}
          {step.careful ? (
            <Callout kind="careful" label={t("careful")}>
              {t.rich(`${key}.careful`, RICH)}
            </Callout>
          ) : null}
          {step.shot ? <Shot src={shotPath(locale, guide.id, section.id, step.id)} alt={title} /> : null}
          {step.link ? <OpenPage href={step.link} /> : null}
        </div>
      </div>
    </li>
  );
}

export function Callout({ kind, label, children }: { kind: "tip" | "careful"; label: string; children: ReactNode }) {
  const tip = kind === "tip";
  const Icon = tip ? Lightbulb : AlertTriangle;
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3 ${tip ? "border-blue-200 bg-blue-50" : "border-amber-200 bg-amber-50"}`}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${tip ? "text-blue-700" : "text-amber-700"}`} strokeWidth={2} aria-hidden="true" />
      <p className="text-[15px] leading-relaxed text-neutral-800">
        <strong className="font-semibold">{label}: </strong>
        {children}
      </p>
    </div>
  );
}
