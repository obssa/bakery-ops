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
  {
    id: "admin",
    roles: ["admin"],
    sections: [
      { id: "start", intro: true, steps: [
          { id: "only-you", points: 4 },
          { id: "setup", link: "/help/setup" },
          { id: "manager-work", careful: true, link: "/help/manager" },
        ] },
      { id: "daily", intro: true, steps: [
          { id: "today", shot: true, points: 2, tip: true, link: "/admin" },
          { id: "approvals", shot: true, careful: true, link: "/admin/shifts" },
          { id: "unlock", points: 2, tip: true, link: "/admin/shifts/history" },
        ] },
      { id: "people", intro: true, steps: [
          { id: "manage", shot: true, points: 3, careful: true, link: "/admin/people" },
          { id: "password" },
          { id: "role" },
          { id: "on-call", tip: true },
        ] },
      { id: "devices", intro: true, steps: [
          { id: "list", shot: true, tip: true, link: "/admin/people/devices" },
          { id: "revoke", shot: true, tip: true, careful: true },
        ] },
      { id: "system", intro: true, steps: [
          { id: "health", shot: true, points: 4, careful: true, link: "/admin/system" },
          { id: "weekly" },
        ] },
      { id: "audit", intro: true, steps: [
          { id: "filter", shot: true, points: 2, tip: true, link: "/admin/audit" },
          { id: "entry", shot: true, tip: true },
          { id: "when", points: 3 },
        ] },
      { id: "problems", steps: [
          { id: "backup" },
          { id: "lost-tablet" },
          { id: "pin-shared" },
          { id: "only-admin" },
          { id: "jobs-failed" },
        ] },
    ],
  },
  {
    id: "manager",
    roles: ["manager"],
    sections: [
      { id: "start", intro: true, steps: [
          { id: "open", points: 5 },
          { id: "admin-only", careful: true },
        ] },
      { id: "today", intro: true, steps: [
          { id: "figures", shot: true, tip: true, link: "/admin" },
          { id: "floor", shot: true, tip: true },
          { id: "morning", points: 5 },
        ] },
      { id: "approvals", intro: true, steps: [
          { id: "queue", shot: true, tip: true, careful: true, link: "/admin/shifts" },
          { id: "lines", shot: true, points: 2 },
          { id: "approve", shot: true, points: 2, careful: true },
          { id: "decide", points: 4, tip: true },
          { id: "cosign", points: 2, tip: true },
          { id: "void", shot: true, points: 3, careful: true, link: "/admin/orders" },
          { id: "void-refuse", points: 3, tip: true },
          { id: "refund", tip: true },
        ] },
      { id: "stock", intro: true, steps: [
          { id: "transfer", shot: true, points: 3, careful: true, link: "/admin/inventory/transfers" },
          { id: "purchase", shot: true, points: 3, careful: true, link: "/admin/inventory/purchases" },
          { id: "receive", shot: true, tip: true, careful: true },
          { id: "reorder", link: "/admin/inventory/reorder" },
        ] },
      { id: "plan", intro: true, steps: [
          { id: "schedule", shot: true, points: 3, tip: true, link: "/admin/planner" },
          { id: "open", shot: true, tip: true },
          { id: "give", points: 2, tip: true, link: "/production" },
        ] },
      { id: "money", intro: true, steps: [
          { id: "reconcile", shot: true, points: 3, tip: true, link: "/admin/payments/reconciliation" },
          { id: "verify", shot: true, points: 2, tip: true, careful: true, link: "/admin/payments" },
        ] },
      { id: "reports", intro: true, steps: [
          { id: "analytics", shot: true, points: 3, tip: true, link: "/admin/analytics" },
          { id: "weekly", points: 3 },
        ] },
      { id: "close", steps: [
          { id: "checklist", points: 4, tip: true },
        ] },
      { id: "problems", steps: [
          { id: "pad-lock", careful: true },
          { id: "pin" },
          { id: "count-stuck", tip: true },
          { id: "missing-product" },
          { id: "stale" },
        ] },
    ],
  },
  {
    id: "cashier",
    roles: ["cashier"],
    sections: [
      { id: "screens", steps: [
          { id: "open", points: 3, link: "/till" },
        ] },
      { id: "start", intro: true, steps: [
          { id: "shift", shot: true, tip: true, careful: true, link: "/till" },
          { id: "count", shot: true, tip: true, careful: true },
          { id: "drawer", shot: true, tip: true, careful: true },
        ] },
      { id: "pay", intro: true, steps: [
          { id: "find", shot: true, tip: true },
          { id: "method", shot: true, tip: true },
          { id: "change", shot: true, points: 1, tip: true, careful: true },
          { id: "receipt", shot: true, tip: true },
          { id: "photo", shot: true, tip: true, careful: true },
          { id: "split", shot: true, careful: true },
        ] },
      { id: "refund", intro: true, steps: [
          { id: "find", shot: true, tip: true },
          { id: "pin", shot: true, tip: true, careful: true },
          { id: "void", tip: true },
        ] },
      { id: "end", intro: true, steps: [
          { id: "close", shot: true, careful: true },
          { id: "declare", shot: true, careful: true },
          { id: "float", shot: true, tip: true, careful: true },
          { id: "after", tip: true },
        ] },
      { id: "problems", steps: [
          { id: "no-shift" },
          { id: "offline" },
          { id: "printer" },
          { id: "pin" },
          { id: "refund-refused" },
          { id: "count-refused" },
        ] },
    ],
  },
  {
    id: "waiter",
    roles: ["waiter"],
    sections: [
      { id: "before", intro: true, steps: [
          { id: "screens" },
          { id: "code", tip: true },
          { id: "tablet", careful: true },
        ] },
      { id: "unlock", intro: true, steps: [
          { id: "name", shot: true, tip: true, link: "/pad" },
          { id: "code", shot: true, points: 1, careful: true, link: "/pad" },
        ] },
      { id: "order", intro: true, steps: [
          { id: "table", shot: true, points: 2, tip: true, link: "/pad" },
          { id: "add", shot: true, points: 3, tip: true },
          { id: "options", shot: true, points: 2, tip: true },
          { id: "cart", shot: true, points: 2, tip: true },
          { id: "sent", shot: true, points: 2, careful: true },
        ] },
      { id: "stock", intro: true, steps: [
          { id: "short", shot: true, points: 2, tip: true },
          { id: "returned", shot: true, points: 2 },
          { id: "cancel", careful: true },
        ] },
      { id: "ready", intro: true, steps: [
          { id: "badge", shot: true, tip: true },
          { id: "serve", shot: true, points: 3, tip: true, link: "/pad" },
        ] },
      { id: "lock", intro: true, steps: [
          { id: "pad", shot: true, points: 2, careful: true },
          { id: "end", points: 4 },
        ] },
      { id: "problems", steps: [
          { id: "send-grey" },
          { id: "offline" },
          { id: "other-waiter" },
          { id: "not-saved" },
          { id: "no-tables" },
          { id: "code-lost" },
        ] },
    ],
  },
  {
    id: "kitchen-bar",
    roles: ["chef", "barista"],
    sections: [
      { id: "before", intro: true, steps: [
          { id: "screens" },
          { id: "sign-in", careful: true, link: "/kds/kitchen" },
          { id: "screen", points: 3, tip: true },
        ] },
      { id: "start", intro: true, steps: [
          { id: "shift", shot: true, points: 3, tip: true, link: "/kds/kitchen" },
          { id: "count", shot: true, points: 4 },
          { id: "review", shot: true, points: 2, tip: true },
          { id: "join" },
        ] },
      { id: "orders", intro: true, steps: [
          { id: "new", shot: true, points: 2, tip: true, link: "/kds/kitchen" },
          { id: "cooking", shot: true, points: 3, careful: true },
          { id: "ready", shot: true, points: 1, tip: true },
          { id: "reject", shot: true, points: 3, tip: true, careful: true },
        ] },
      { id: "stock", intro: true, steps: [
          { id: "strip", shot: true, points: 1 },
          { id: "request", shot: true, points: 2, tip: true, careful: true },
        ] },
      { id: "close", intro: true, steps: [
          { id: "confirm", shot: true, points: 2, careful: true },
          { id: "count", shot: true, points: 2 },
          { id: "notes" },
          { id: "sent-back" },
        ] },
      { id: "problems", steps: [
          { id: "not-live" },
          { id: "no-shift" },
          { id: "forbidden" },
          { id: "blocked" },
          { id: "no-sound" },
        ] },
    ],
  },
  {
    id: "bakers",
    roles: ["cake_baker", "bread_baker"],
    sections: [
      { id: "screens", steps: [
          { id: "open", points: 3, link: "/production" },
        ] },
      { id: "start", intro: true, steps: [
          { id: "begin", tip: true },
        ] },
      { id: "board", intro: true, steps: [
          { id: "columns", shot: true, tip: true },
        ] },
      { id: "requests", intro: true, steps: [
          { id: "card", shot: true, tip: true, careful: true },
          { id: "open", shot: true, tip: true, careful: true },
        ] },
      { id: "batch", intro: true, steps: [
          { id: "start", shot: true, tip: true, careful: true },
          { id: "oven", shot: true, careful: true },
          { id: "finish", shot: true, tip: true, careful: true },
          { id: "waiting", shot: true, tip: true },
        ] },
      { id: "confirm", intro: true, steps: [
          { id: "find", shot: true, tip: true },
          { id: "open", shot: true, tip: true, careful: true },
        ] },
      { id: "stock", steps: [
          { id: "transfer", tip: true },
        ] },
      { id: "count", intro: true, steps: [
          { id: "close", shot: true, careful: true },
          { id: "open", shot: true },
          { id: "lines", shot: true, tip: true, careful: true },
          { id: "review", shot: true, tip: true, careful: true },
          { id: "cosign", shot: true, points: 1, tip: true, careful: true, link: "/admin/shifts" },
        ] },
      { id: "problems", steps: [
          { id: "taken" },
          { id: "short" },
          { id: "no-shift" },
          { id: "sent-back" },
          { id: "count-sent-back" },
        ] },
    ],
  },
  {
    id: "problems",
    roles: [],
    sections: [
      { id: "sign-in", intro: true, steps: [
          { id: "wrong-password", tip: true, careful: true, link: "/admin/people" },
          { id: "switched-off", link: "/admin/people" },
          { id: "code-wrong", careful: true, link: "/admin/people" },
          { id: "pad-locked", careful: true },
          { id: "pin-rejected", tip: true, careful: true },
        ] },
      { id: "tablet", intro: true, steps: [
          { id: "not-enrolled", link: "/admin/people/devices" },
          { id: "revoked", tip: true, link: "/admin/people/devices" },
          { id: "offline", points: 2, careful: true },
          { id: "not-saved", points: 3, tip: true },
          { id: "update" },
          { id: "crash" },
        ] },
      { id: "orders", steps: [
          { id: "out-of-stock", points: 2, tip: true },
          { id: "shortfall", tip: true },
          { id: "not-owner" },
          { id: "kds-no-station", link: "/admin/people" },
          { id: "ready-refused", careful: true },
        ] },
      { id: "till", steps: [
          { id: "no-shift", careful: true, link: "/till" },
          { id: "amounts", tip: true },
          { id: "reference", tip: true, careful: true, link: "/admin/payments/channels" },
          { id: "photo", tip: true },
          { id: "settled" },
          { id: "void-paid", points: 2 },
          { id: "refund", points: 6, link: "/help/cashier" },
          { id: "printer", tip: true, link: "/admin/payments/receipts" },
        ] },
      { id: "stock", steps: [
          { id: "shift-required", tip: true },
          { id: "already-open" },
          { id: "start-forbidden" },
          { id: "transfer-short", careful: true, link: "/admin/inventory/transfers" },
          { id: "no-destination" },
          { id: "count-refused", points: 5 },
          { id: "blocked-pending", tip: true, link: "/admin/shifts" },
          { id: "approve-self", tip: true, link: "/admin/shifts" },
          { id: "adjustment-short" },
          { id: "duplicate-invoice", careful: true, link: "/admin/inventory/purchases" },
        ] },
      { id: "production", steps: [
          { id: "taken", tip: true },
          { id: "ingredient-short", careful: true, link: "/production" },
          { id: "self-confirm", tip: true },
          { id: "cannot-cancel" },
        ] },
      { id: "people", steps: [
          { id: "no-access" },
          { id: "own-role", link: "/admin/people" },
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
