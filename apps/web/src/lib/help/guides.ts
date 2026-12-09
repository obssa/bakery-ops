import type { Role } from "../api/types";

// The in-app Help (ADR 0034): every guide, its sections and its steps, in reading order. The words are in the message files under `help`
// (both languages, so the bilingual checks cover them); this registry says what exists, in which order, with which picture. A step's
// message keys are help.<guide>.<section>.<step>.{title, body, p1…pN, tip, careful}, a section's help.<guide>.<section>.{title, intro}, a
// guide's help.guides.<guide>.{title, summary, for}. Keys use underscores where an address uses a hyphen (messageKey).
//
// A step with `shot` shows the picture public/help/<locale>/<guide>/<section>-<step>.webp, taken on the CI stack by the guide's capture spec
// (e2e/p6/screens-guide-*.spec.ts) with numbered markers over the controls the step names, and committed by the owner (ADR 0006: the
// pipeline never commits). e2e/p6/screens-help-logic.spec.ts fails when a picture or a message is missing in either language.

export const GUIDE_IDS = ["how-it-works", "setup", "admin", "manager", "cashier", "waiter", "kitchen-bar", "bakers", "problems"] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export interface GuideStep {
  id: string;
  /** a picture of this step (public/help/<locale>/<guide>/<section>-<step>.webp) */
  shot?: boolean;
  /** how many short points follow the body (p1…pN) */
  points?: number;
  /** a "Tip" box after the step */
  tip?: boolean;
  /** a "Careful" box after the step */
  careful?: boolean;
  /** the page the step is done on: an "Open this page" link for whoever may open it (lib/access.ts) */
  link?: string;
}

export interface GuideSection {
  id: string;
  /** an intro paragraph under the section's title */
  intro?: boolean;
  /** a section drawn from data rather than steps */
  special?: "roles";
  steps: GuideStep[];
}

export interface Guide {
  id: GuideId;
  /** the roles the guide is written for, to put the reader's own first on the Help home; empty: everyone */
  roles: readonly Role[];
  sections: GuideSection[];
}

/** A guide's or a section's id as a message key segment. */
export function messageKey(id: string): string {
  return id.replace(/-/g, "_");
}

/** The address of a guide, without the locale ("/help/setup"). */
export function guideHref(id: GuideId, section?: string): string {
  return `/help/${id}${section ? `#${section}` : ""}`;
}

/** The file of a step's picture under public/, in one language. */
export function shotPath(locale: string, guide: GuideId, section: string, step: string): string {
  return `help/${locale}/${guide}/${section}-${step}.webp`;
}

export const GUIDES: readonly Guide[] = [
  {
    id: "how-it-works",
    roles: [],
    sections: [
      { id: "big-picture", intro: true, steps: [
          { id: "one-system", points: 5 },
          { id: "screens", points: 6, tip: true },
        ] },
      { id: "orders", intro: true, steps: [
          { id: "take", points: 3, link: "/pad" },
          { id: "stock-gate", careful: true },
          { id: "kitchen", points: 3, link: "/kds/kitchen" },
          { id: "ready", tip: true },
          { id: "served" },
          { id: "pay", points: 4, link: "/till" },
          { id: "fix", careful: true },
        ] },
      { id: "production", intro: true, steps: [
          { id: "ask", points: 4 },
          { id: "bake", link: "/production" },
          { id: "confirm", tip: true },
          { id: "display" },
        ] },
      { id: "stock", intro: true, steps: [
          { id: "places" },
          { id: "moves", points: 6 },
          { id: "low", link: "/admin/inventory/reorder" },
          { id: "correct" },
        ] },
      { id: "shifts", intro: true, steps: [
          { id: "start" },
          { id: "close", tip: true },
          { id: "decide", points: 3, link: "/admin/shifts" },
        ] },
      { id: "roles", intro: true, special: "roles", steps: [] },
      { id: "everyday", intro: true, steps: [
          { id: "sign-in", careful: true },
          { id: "sync", points: 4 },
          { id: "language", tip: true },
          { id: "bell" },
          { id: "help" },
        ] },
    ],
  },
  {
    id: "setup",
    roles: ["admin"],
    sections: [
      { id: "before", intro: true, steps: [
          { id: "prepare", points: 7 },
          { id: "checklist", shot: true, tip: true, link: "/admin" },
        ] },
      { id: "sign-in", intro: true, steps: [
          { id: "login", shot: true, careful: true },
          { id: "menu", shot: true },
        ] },
      { id: "brand", intro: true, steps: [
          { id: "name", shot: true, tip: true, link: "/admin/system" },
          { id: "clock", shot: true },
        ] },
      { id: "stations", intro: true, steps: [
          { id: "add", shot: true, points: 2, link: "/admin/people" },
          { id: "table", shot: true },
        ] },
      { id: "places", intro: true, steps: [
          { id: "add", shot: true, tip: true, link: "/admin/inventory" },
        ] },
      { id: "catalog", intro: true, steps: [
          { id: "categories", shot: true, link: "/admin/catalog" },
          { id: "ingredient", shot: true, tip: true },
          { id: "product", shot: true, points: 3, link: "/admin/catalog/new" },
          { id: "recipe", shot: true, careful: true },
          { id: "photo", shot: true },
        ] },
      { id: "suppliers", steps: [
          { id: "add", shot: true, link: "/admin/inventory/suppliers" },
        ] },
      { id: "opening", intro: true, steps: [
          { id: "count", shot: true, tip: true, careful: true, link: "/admin/inventory/opening" },
          { id: "transfer", shot: true, tip: true, link: "/admin/inventory/transfers" },
        ] },
      { id: "payments", steps: [
          { id: "channels", shot: true, points: 2, link: "/admin/payments/channels" },
          { id: "receipt", shot: true, link: "/admin/payments/receipts" },
        ] },
      { id: "tables", steps: [
          { id: "several", shot: true, tip: true, link: "/admin/tables" },
        ] },
      { id: "people", intro: true, steps: [
          { id: "add", shot: true, careful: true, link: "/admin/people" },
          { id: "manage", shot: true, tip: true },
          { id: "code", shot: true, careful: true },
        ] },
      { id: "devices", steps: [
          { id: "enrol", shot: true, tip: true, link: "/admin/people/devices" },
        ] },
      { id: "shifts", intro: true, steps: [
          { id: "rules", shot: true, points: 3, link: "/admin/system/counting" },
          { id: "templates", shot: true, link: "/admin/shifts/templates" },
          { id: "roster", shot: true, link: "/admin/shifts/roster" },
          { id: "reorder", shot: true, link: "/admin/inventory/reorder" },
        ] },
      { id: "finish", intro: true, steps: [
          { id: "done", shot: true },
          { id: "practise" },
          { id: "first-day" },
        ] },
    ],
  },
];

export function guideOf(id: GuideId): Guide | null {
  return GUIDES.find((guide) => guide.id === id) ?? null;
}

/** The guides before and after one, in reading order, for the links at a guide's foot. */
export function neighbours(id: GuideId): { previous: Guide | null; next: Guide | null } {
  const index = GUIDES.findIndex((guide) => guide.id === id);
  return { previous: index > 0 ? GUIDES[index - 1]! : null, next: index >= 0 && index < GUIDES.length - 1 ? GUIDES[index + 1]! : null };
}

/** Every picture the guides show, for the check that each exists in both languages. */
export function allShots(): { guide: GuideId; section: string; step: string }[] {
  return GUIDES.flatMap((guide) => guide.sections.flatMap((section) => section.steps.filter((step) => step.shot).map((step) => ({ guide: guide.id, section: section.id, step: step.id }))));
}

/** Every message key the guides read, for the check that each exists in both languages. */
export function allKeys(): string[] {
  const keys: string[] = [];
  for (const guide of GUIDES) {
    const g = messageKey(guide.id);
    keys.push(`help.guides.${g}.title`, `help.guides.${g}.summary`, `help.guides.${g}.for`);
    for (const section of guide.sections) {
      const s = `help.${g}.${messageKey(section.id)}`;
      keys.push(`${s}.title`);
      if (section.intro) keys.push(`${s}.intro`);
      for (const step of section.steps) {
        const k = `${s}.${messageKey(step.id)}`;
        keys.push(`${k}.title`, `${k}.body`);
        for (let i = 1; i <= (step.points ?? 0); i += 1) keys.push(`${k}.p${i}`);
        if (step.tip) keys.push(`${k}.tip`);
        if (step.careful) keys.push(`${k}.careful`);
      }
    }
  }
  return keys;
}
