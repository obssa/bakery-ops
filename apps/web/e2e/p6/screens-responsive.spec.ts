import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ROUTES } from "../../src/lib/access";
import type { Api } from "../support/api";
import { freshDevice } from "../support/devices";
import { live } from "../support/env";
import { loginOnce } from "../support/fixture";
import { openAs } from "../support/pad";

// Every page on every device tier (Ramin 2026-12-04: "make sure all the pages are mobile responsive even for small phones, and great on
// tablets"; ADR 0033). In project p6-a11y, on the seeded demo bakery, as its admin (who can open every
// page: the list is lib/access.ts ROUTES, so a new page joins the sweep by itself).
//
// Each page is opened once per kind of device and the window is then resized through that kind's widths, so the sweep stays a few minutes
// long; a screen that lays itself out in JS (lib/useLayout.ts, lib/useWide.ts) follows the resize as a turned tablet does:
//   phone   360 x 740 and 390 x 844, touch, mobile viewport (in English and in Amharic, whose words are longer)
//   tablet  768 x 1024, 820 x 1180 (held upright), 1024 x 768, 1180 x 820 and 1366 x 1024 (on its side), touch
//   desktop 1440 x 900
//
// What fails: the page scrolls sideways at any of these widths (a table may scroll inside its own box; the page never). The finding names
// the widest elements that stick out, so the run says what to fix. What is recorded, not yet failed on: controls on a touch screen smaller
// than 44 x 44 px (test-results/screens/responsive/<kind>-<locale>.json, in the artifact "screens", and the run's annotations). Each
// responsive PR fixes a part of that list.
// At 390 and 820 every page is also saved under test-results/screens/responsive/ for review, with the artifact "screens".

interface Size {
  width: number;
  height: number;
}

const KINDS = {
  phone: { use: { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, sizes: [{ width: 390, height: 844 }, { width: 360, height: 740 }], shots: [390] },
  tablet: {
    use: { isMobile: false, hasTouch: true },
    sizes: [
      { width: 820, height: 1180 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1180, height: 820 },
      { width: 1366, height: 1024 },
    ],
    shots: [820],
  },
  desktop: { use: { isMobile: false, hasTouch: false }, sizes: [{ width: 1440, height: 900 }], shots: [] },
} as const satisfies Record<string, { use: object; sizes: Size[]; shots: number[] }>;

type Kind = keyof typeof KINDS;

/** The pages to open: every route of the access table; a record page without its ?id shows its own "choose one" state, which is drawn too. */
const PAGES = Object.keys(ROUTES).map((route) => (route === "/" ? "" : `${route.replace(/^\//, "")}/`));

const SHOTS = path.join("test-results", "screens", "responsive");
const REPORTS = SHOTS;

let signedIn: Promise<{ admin: Api; device: string }> | null = null;

/** The demo bakery's admin and a device enrolled there for this sweep. Once per worker. */
function demoAdmin(): Promise<{ admin: Api; device: string }> {
  signedIn ??= (async () => {
    const phone = process.env.DEMO_ADMIN_PHONE ?? "";
    const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
    if (!phone || !password) throw new Error("DEMO_ADMIN_PHONE and DEMO_ADMIN_PASSWORD must be set (e2e.yml): the e2e job seeds the demo bakery.");
    const { api: admin } = await loginOnce(phone, password);
    return { admin, device: await freshDevice(admin, "responsive") };
  })();
  signedIn.catch(() => (signedIn = null));
  return signedIn;
}

/** Waits for the page to show its content: the main region, then no skeleton and no "Loading…" line left (or 15 s, whichever comes first). */
async function settle(page: Page): Promise<void> {
  await expect(page.locator("#content, main").first()).toBeVisible({ timeout: 30_000 });
  await page
    .waitForFunction(
      () => {
        const busy = document.querySelector('[class*="animate-skeleton"], [aria-busy="true"]');
        const loading = Array.from(document.querySelectorAll("main p, main [role=status]")).some((el) => /^(Loading|Checking|በመጫን)/.test(el.textContent?.trim() ?? ""));
        return !busy && !loading;
      },
      null,
      { timeout: 15_000, polling: 250 },
    )
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

interface Overflow {
  scrollWidth: number;
  clientWidth: number;
  culprits: string[];
}

/** Whether the page scrolls sideways now, and if it does, the outermost elements that stick out past the window (not clipped by a box that scrolls). */
async function overflowOf(page: Page): Promise<Overflow | null> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const vw = root.clientWidth;
    if (root.scrollWidth <= vw + 1) return null;
    const describe = (el: Element): string => {
      const box = el.getBoundingClientRect();
      const cls = (el.getAttribute("class") ?? "").split(/\s+/).slice(0, 6).join(".");
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `<${el.tagName.toLowerCase()}${cls ? ` .${cls}` : ""}> ${Math.round(box.left)}..${Math.round(box.right)}px${text ? ` "${text}"` : ""}`;
    };
    const clipped = (el: Element): boolean => {
      // an absolutely placed element (a reader-only label in a table's cell) is clipped only by a box that holds its containing block:
      // a scroll box that is not `relative` lets it out, and the page scrolls sideways for it
      const absolute = getComputedStyle(el).position === "absolute";
      const holder = absolute && el instanceof HTMLElement ? el.offsetParent : null;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const style = getComputedStyle(p);
        if (absolute && !(holder && (holder === p || p.contains(holder)))) continue;
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
          const box = p.getBoundingClientRect();
          if (box.right <= vw + 1 && box.left >= -1) return true;
        }
      }
      return false;
    };
    const out: Element[] = [];
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.right <= vw + 1 && box.left >= -1) continue;
      const style = getComputedStyle(el);
      if (style.position === "fixed" || style.visibility === "hidden") continue;
      if (clipped(el)) continue;
      if (out.some((o) => o.contains(el))) continue;
      out.push(el);
    }
    return { scrollWidth: root.scrollWidth, clientWidth: vw, culprits: out.slice(0, 6).map(describe) };
  });
}

/** The controls in the page's main region drawn smaller than 44 x 44 px (a link inside a sentence is not a control here). */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const main = document.querySelector("#content, main") ?? document.body;
    for (const el of Array.from(main.querySelectorAll<HTMLElement>('button, a[href], select, input:not([type=hidden]), [role="tab"], [role="button"]'))) {
      if (!el.checkVisibility()) continue;
      const style = getComputedStyle(el);
      if (el.tagName === "A" && style.display === "inline") continue;
      // a checkbox or a radio inside its label: the label is the target
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") && el.closest("label")) continue;
      let box = el.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      // what a finger can press: a field's label, or the framed box that holds it and nothing else to press (the 44 px toolbar fields, whose
      // input is the box less its border), or a stretched ::after that covers its card (the till's and the orders' cards: the title is the
      // button, the whole card its tap area)
      const after = getComputedStyle(el, "::after");
      const field = el.tagName === "INPUT" || el.tagName === "SELECT";
      const frame = field && el.parentElement && el.parentElement.querySelectorAll("button, a[href], select, input, textarea").length === 1 ? el.parentElement : null;
      const holder = after.content !== "none" && after.position === "absolute" ? (style.position === "static" ? el.offsetParent : el) : field ? (el.closest("label") ?? frame) : null;
      if (holder) {
        const outer = holder.getBoundingClientRect();
        if (outer.width * outer.height > box.width * box.height) box = outer;
      }
      if (box.height >= 43.5 && box.width >= 43.5) continue;
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      out.push(`${el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return Array.from(new Set(out)).slice(0, 12);
  });
}

function sweep(kind: Kind, locale: "en" | "am") {
  const spec = KINDS[kind];
  test.describe(`responsive: ${kind} (${locale})`, () => {
    test.skip(live, "CI only: the sweep reads the seeded demo bakery");
    test.use({ ...spec.use, viewport: spec.sizes[0] });

    test(`no page scrolls sideways on a ${kind} (${spec.sizes.map((s) => s.width).join(", ")} px, ${locale})`, async ({ page }) => {
      test.setTimeout(900_000);
      const { admin, device } = await demoAdmin();
      const overflows: string[] = [];
      const targets: Record<string, string[]> = {};
      let opened = false;

      for (const pagePath of PAGES) {
        const url = `${locale}/${pagePath}`;
        await page.setViewportSize(spec.sizes[0]);
        try {
          if (opened) await page.goto(url);
          else {
            await openAs(page, admin, url, { device });
            opened = true;
          }
          await settle(page);
        } catch (error) {
          overflows.push(`${url}: did not open: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          continue;
        }
        for (const size of spec.sizes) {
          await page.setViewportSize(size);
          // a resize re-lays the page (and a JS layout re-renders): give it two frames and a breath
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          await page.waitForTimeout(150);
          const overflow = await overflowOf(page);
          if (overflow) {
            overflows.push(`${url} at ${size.width}px: the page is ${overflow.scrollWidth}px wide in a ${overflow.clientWidth}px window; sticking out: ${overflow.culprits.join("; ")}`);
          }
          if (spec.use.hasTouch) {
            const small = await smallTargets(page);
            if (small.length > 0) targets[`${url} at ${size.width}px`] = small;
          }
          if ((spec.shots as readonly number[]).includes(size.width)) {
            mkdirSync(SHOTS, { recursive: true });
            const name = `${pagePath.replace(/\/$/, "").replace(/\//g, "_") || "start"}-${size.width}-${locale}.png`;
            await page.screenshot({ path: path.join(SHOTS, name) });
          }
        }
      }

      mkdirSync(REPORTS, { recursive: true });
      writeFileSync(path.join(REPORTS, `${kind}-${locale}.json`), JSON.stringify({ overflows, smallTargets: targets }, null, 2));
      const smallCount = Object.keys(targets).length;
      if (smallCount > 0) test.info().annotations.push({ type: "small touch targets", description: `${smallCount} page widths; see test-results/screens/responsive/${kind}-${locale}.json` });

      expect(overflows, `pages that scroll sideways on a ${kind} (${locale}):\n${overflows.join("\n")}`).toEqual([]);
    });
  });
}

sweep("phone", "en");
sweep("phone", "am");
sweep("tablet", "en");
sweep("desktop", "en");
