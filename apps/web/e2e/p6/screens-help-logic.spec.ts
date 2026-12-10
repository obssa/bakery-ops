import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { canOpen, ROUTES } from "../../src/lib/access";
import type { Me, Role, StationCode } from "../../src/lib/api/types";
import { allKeys, allShots, GUIDE_IDS, GUIDES, guideHref, messageKey, shotPath } from "../../src/lib/help/guides";
import { HELP_ROLES, HELP_SCREENS, ROLE_SCREENS, SCREEN_ROUTE, type Access } from "../../src/lib/help/roles";
import { PAGE_GUIDES, pageGuide } from "../../src/lib/help/pageGuides";
import { SETUP_GUIDE_ANCHORS } from "../../src/lib/setupChecklist";

// The in-app Help (ADR 0034) as plain data, checked without a page (it runs in p6-a11y beside the screenshots):
// 1. every word a guide reads exists in both languages, so no guide shows a raw key;
// 2. every picture a guide shows exists in both languages and stays small, so no guide shows a broken image;
// 3. each guide has its page and its access rule, and every "Open this page" link points at a page the app has;
// 4. each step of the setup checklist points at a step of the setup guide, and each page's "Guide for this page" at a part of a guide;
// 5. "Who does what" says what the API's own permission matrix says, so the Help never promises a screen a role cannot open.

const WEB = resolve(__dirname, "../..");
const REGISTRY = resolve(WEB, "../api/app/Modules/Identity/Contracts/PermissionRegistry.php");
const MESSAGES = { en: read("en"), am: read("am") };

function read(locale: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(WEB, "messages", `${locale}.json`), "utf8")) as Record<string, unknown>;
}

function lookup(tree: Record<string, unknown>, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), tree);
}

test.describe("the in-app Help (ADR 0034)", () => {
  test("every guide word exists in English and Amharic, and is not left in English", () => {
    const keys = allKeys();
    expect(keys.length).toBeGreaterThan(50);
    for (const key of keys) {
      const en = lookup(MESSAGES.en, key);
      const am = lookup(MESSAGES.am, key);
      expect(typeof en, `en ${key}`).toBe("string");
      expect(typeof am, `am ${key}`).toBe("string");
      expect(am, `am ${key} is still the English text`).not.toBe(en);
      // the rich tags a guide may use (GuideView RICH) are the same in both languages, so neither shows a raw tag
      const tags = (text: string) => [...text.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort();
      expect(tags(am as string), `tags of ${key}`).toEqual(tags(en as string));
      expect(tags(en as string).every((tag) => /^<\/?(b|ui)>$/.test(tag)), `tags of ${key}`).toBe(true);
    }
  });

  test("the Amharic guides carry no English words", () => {
    // the screen sweep's rule (e2e/support/amharic.ts): only ETB and a few file formats stay in Latin script
    for (const key of allKeys()) {
      const am = (lookup(MESSAGES.am, key) as string).replace(/<\/?(b|ui)>/g, "").replace(/\bETB\b/g, "");
      expect(am, `am ${key}`).not.toMatch(/[A-Za-z]/);
    }
  });

  test("every guide has its page, its access rule open to all, and a title on the Help home", () => {
    expect(GUIDES.length).toBeGreaterThan(0);
    expect(ROUTES["/help"]).toEqual({ anyOf: [] });
    for (const guide of GUIDES) {
      expect(GUIDE_IDS).toContain(guide.id);
      expect(existsSync(join(WEB, "src", "app", "[locale]", "help", guide.id, "page.tsx")), `page of ${guide.id}`).toBe(true);
      expect(ROUTES[guideHref(guide.id)], `rule of ${guide.id}`).toEqual({ anyOf: [] });
      expect(new Set(guide.sections.map((s) => s.id)).size, `section ids of ${guide.id}`).toBe(guide.sections.length);
      expect(lookup(MESSAGES.en, `help.guides.${messageKey(guide.id)}.title`)).toBeTruthy();
    }
  });

  test("every link to a page points at a page the app lists", () => {
    for (const guide of GUIDES)
      for (const section of guide.sections)
        for (const step of section.steps) if (step.link) expect(ROUTES[step.link], `${guide.id} ${section.id} ${step.id}: ${step.link}`).toBeTruthy();
  });

  test("every step of the setup checklist opens a step of the setup guide", () => {
    const setup = GUIDES.find((guide) => guide.id === "setup");
    expect(setup, "the setup guide").toBeTruthy();
    const anchors = new Set(setup!.sections.flatMap((section) => section.steps.map((step) => `${section.id}-${step.id}`)));
    for (const [id, anchor] of Object.entries(SETUP_GUIDE_ANCHORS)) expect(anchors.has(anchor), `${id} → ${anchor}`).toBe(true);
  });

  test("every page's \"Guide for this page\" opens a section or a step its guide has, from a page the app lists", () => {
    expect(Object.keys(PAGE_GUIDES).length).toBeGreaterThan(20);
    for (const [route, { guide, anchor }] of Object.entries(PAGE_GUIDES)) {
      expect(ROUTES[route], `${route} is a page`).toBeTruthy();
      const found = GUIDES.find((g) => g.id === guide);
      expect(found, `${route} → guide ${guide}`).toBeTruthy();
      const anchors = new Set(found!.sections.flatMap((section) => [section.id, ...section.steps.map((step) => `${section.id}-${step.id}`)]));
      expect(anchors.has(anchor), `${route} → ${guide}#${anchor}`).toBe(true);
    }
    // the path as the router gives it, with or without the export's trailing slash; a page not listed has no link
    expect(pageGuide("/admin/people/")).toEqual(PAGE_GUIDES["/admin/people"]);
    expect(pageGuide("/admin")).toEqual(PAGE_GUIDES["/admin"]);
    expect(pageGuide("/pad")).toBeNull();
  });

  test("every picture exists in both languages and stays small", () => {
    for (const { guide, section, step } of allShots()) {
      for (const locale of ["en", "am"]) {
        const file = join(WEB, "public", shotPath(locale, guide, section, step));
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size, file).toBeLessThan(250_000);
      }
    }
  });
});

// --- "Who does what" against the API's matrix ---------------------------------------------------------------------------------------------

function registry(): Record<string, string[]> {
  const php = readFileSync(REGISTRY, "utf8");
  const list = (text: string) => [...text.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  const roles = list(/const array ROLES = \[([^\]]*)\]/.exec(php)![1]!);
  const floor = list(/const array FLOOR = \[([^\]]*)\]/.exec(php)![1]!);
  const matrix = /const array MATRIX = \[([\s\S]*?)\n {4}\];/.exec(php)![1]!;
  const out: Record<string, string[]> = Object.fromEntries(roles.map((role) => [role, []]));
  for (const [, permission, holders] of matrix.matchAll(/^\s*'([a-z_.]+)' => (self::EVERYONE|self::FLOOR|\[[^\]]*\]),/gm)) {
    const who = holders === "self::EVERYONE" ? roles : holders === "self::FLOOR" ? floor : list(holders!);
    for (const role of who) out[role]!.push(permission!);
  }
  return out;
}

const ALL_STATIONS: StationCode[] = ["till", "kitchen", "bar", "cake_room", "bakery", "store"];

function person(permissions: string[], stations: StationCode[]): Me {
  return {
    user: { id: 1, name: "x" } as Me["user"],
    permissions,
    locale: "en",
    acting: null,
    device: null,
    work_stations: stations.map((code, i) => ({ station_id: i + 1, code, name_en: code, name_am: code }) as Me["work_stations"][number]),
  };
}

test("Who does what matches the API's permission matrix", () => {
  const matrix = registry();
  expect(Object.keys(matrix).sort()).toEqual([...HELP_ROLES].sort());
  for (const role of HELP_ROLES) {
    for (const screen of HELP_SCREENS) {
      const route = SCREEN_ROUTE[screen];
      const anywhere = canOpen(person(matrix[role]!, []), route);
      const atStation = canOpen(person(matrix[role]!, ALL_STATIONS), route);
      const expected: Access = anywhere ? "yes" : atStation ? "station" : "no";
      expect(ROLE_SCREENS[role as Role][screen], `${role} ${screen}`).toBe(expected);
    }
  }
});
