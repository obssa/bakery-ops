import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { expectAccessible, fontsReady, settledAnimations } from "../support/a11y";
import { uuid, type Api } from "../support/api";
import { demoPerson, demoProduction } from "../support/demoProduction";
import { freshDevice } from "../support/devices";
import { live } from "../support/env";
import { loginOnce, unitLookup } from "../support/fixture";
import { keypadHeading, lockHeading, openAs, typeCode } from "../support/pad";
import { dropFile, FIXTURE_PHOTO } from "../support/productPhoto";
import { currentShift, ensureOpenShift, finishClosingCounts, resolvePendingCounts, settleStation } from "../support/shifts";

// Screenshots for review (brief "Design fidelity"; phase-6 plan section 7), in project p6-a11y, so they run in e2e-p6 on the demo bakery
// that SEED_PHASE=6 gives its demo photos. Each Phase 6 step that rebuilds a screen captures it here, at 1180 x 820 for a station screen
// (the tablet the design boards are drawn for) and 1440 x 900 for an admin page, in English and once in Amharic, under
// test-results/screens/<screen>-<size>-<locale>.png. e2e-p6 uploads the folder as the artifact "screens" on every run; the coordinator
// compares each picture with its board before the merge. Nothing is asserted about pixels (no golden images, plan 10.2 Q18): the specs
// only bring each screen to the state its board shows.
//
// Step 6.3a: the waiter pad (Pad.dc.html): the lock screen's keypad, the menu with an order of three lines at a table, the tables sheet
// open, My orders, and the menu in Amharic; and the station top bar every station screen now has (its Screens menu).
//
// Step 6.3b: the kitchen and bar displays (Kitchen.dc.html) with a ticket in each column, and the till (Till.dc.html) with an order chosen,
// its pay sheet beside the list, the cash received typed and the change shown. The tickets and the orders are sent here, in the demo
// bakery, by its waiter; the kitchen and the bar make some of them, so New, Cooking and Ready each hold one.
//
// Step 6.3c: the production board (Production.dc.html) with a card in each column, a request card open, New batch and the display case;
// and the count screen (the spec's primitives) with a line that differs and one not counted yet. The count closes or starts the cake
// room's shift, so it runs last of the station screens and leaves the shift open again.
//
// Step 6.4a: the admin frame and its first pages, as the demo bakery's admin, at 1440 x 900: Today (Admin.dc.html) in English and in
// Amharic, the catalog list as a table and as pad cards (CatalogList.dc.html), the Orders board in the new frame, and the sidebar as the
// drawer of an 820 px tablet held upright.
//
// Step 6.4b: the admin's product page at 1440 x 900 (ProductPhoto.dc.html, PhotoStates.dc.html): with a photo (en, am), the framing step,
// no photo yet and a refusal (the describe at the end).
//
// Step 6.4c: the Sell and Make screens on the admin primitives, at 1440 x 900 as the demo bakery's admin, each brought to the state the
// catalog list's board would draw it in (loaded, its first rows in view): the Orders board with a card's timeline open, an order's record,
// Payments, Payment methods, Reconciliation and Receipt settings, the stock list, the ledger, purchases with one open, suppliers,
// transfers, reorder and the planner, in English, and Payments and the stock list in Amharic.
//
// phase-6/shift-strip: the shift's attention strip (the describe at the end): the till with no shift, with a count in progress, with the shift
// open, and each with the panel open, at 1180 x 820 and at 390 x 844; the kitchen display at night with the strip, a refusal and the panel; the
// production board with the strip. It settles shifts, so it runs last, and it puts them back. The one thing it asserts about a picture: at the
// phone's width the page does not scroll sideways, on the demo bakery's real names and order cards, which are longer than the fixtures'.
//
// phase-6/new-item-page: the new item page (no board; ProductPhoto.dc.html's cards and fresh-counter.md 4.3) at 1440 x 900 and 390 x 844, in
// English and in Amharic: a product filled in, an ingredient, and a product sent with its errors; at 1440 x 900 in English, the whole
// product page with "More options" open, the "New category" dialog, and the catalog's "Categories" drawer. Nothing is created: the captures
// stop before "Create", except the one sent empty, which the page refuses itself. At the phone's width the page must not scroll sideways.
//
// phase-6/admin-tables (the Phase 6 follow-up, the describe after it): Admin > Tables as the demo bakery's admin, at 1440 x 900 and at
// 390 x 844, in English and in Amharic: the grid of the demo tables with their states, a table's Edit drawer, "Add table" refused on a code
// that is taken (nothing is written) and "Add several". At the phone's width the page must not scroll sideways.
//
// phase-6/recipe-editor-layout (in the product page's describe): the "Recipe and cost" drawer at 1440 x 900 and at 390 x 844, in English and
// in Amharic: a product made to order with no recipe yet (created for the capture, switched off after) with two lines typed, and a demo
// product's form for its next version. At the phone's width neither the page nor the drawer scrolls sideways.

const SHOTS = path.join("test-results", "screens");
const TABLET = { width: 1180, height: 820 };
const MESSAGES = { en, am } as const;

interface DemoAccount {
  api: { token: string | null };
  device: string;
  /** the name the pad's lock screen shows (ADR 0035: the waiter picks it before typing the code) */
  name: string;
  code: string;
}

interface DemoBakery {
  admin: Api;
  device: string;
  users: { id: number; phone: string; name: string; roles: string[] }[];
}

let bakery: Promise<DemoBakery> | null = null;

/** The demo bakery as its admin sees it, and a tablet enrolled there for these captures. Once per worker. */
function demoBakery(): Promise<DemoBakery> {
  bakery ??= (async () => {
    const phone = process.env.DEMO_ADMIN_PHONE ?? "";
    const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
    if (!phone || !password) throw new Error("DEMO_ADMIN_PHONE and DEMO_ADMIN_PASSWORD must be set (e2e.yml): the e2e job seeds the demo bakery.");
    const { api: admin } = await loginOnce(phone, password);
    const device = await freshDevice(admin, "screens");
    const users = (await admin.get<{ data: { id: number; phone: string; name: string; roles: string[] }[] }>("/users")).data;
    return { admin, device, users };
  })();
  bakery.catch(() => (bakery = null));
  return bakery;
}

/** The first demo account of `role`, signed in on the captures' tablet, with a fresh short code (every demo account has the demo password). */
async function demoAccount(role: string): Promise<DemoAccount> {
  const demo = await demoBakery();
  const user = demo.users.find((u) => u.roles.includes(role));
  if (!user) throw new Error(`the demo bakery has no ${role}`);
  const { api } = await loginOnce(user.phone, process.env.DEMO_ADMIN_PASSWORD ?? "");
  const { short_code: code } = await demo.admin.post<{ short_code: string }>(`/users/${user.id}/short-code/reset`);
  return { api, device: demo.device, name: user.name, code };
}

/**
 * Saves the page as it is now, once it shows its loaded state: none of the `loading` texts is on it any more (a screen's "Loading…" and
 * "Checking the shift…" lines), its fonts and the photos in view have loaded, and every animation that ends has ended (a sheet sliding in
 * would be caught half way; the skeletons' endless pulse is not waited for).
 */
/** `fullPage`: the whole page, for a screen taller than the window (6.4b's framing step, drawn on a 1180 px tall board). */
async function capture(page: Page, name: string, loading: string[] = [], fullPage = false): Promise<void> {
  for (const text of loading) await expect(page.getByText(text, { exact: true })).toHaveCount(0, { timeout: 30_000 });
  await fontsReady(page);
  await page
    .waitForFunction(
      () =>
        Array.from(document.images).every((img) => {
          const box = img.getBoundingClientRect();
          const inView = box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
          return !inView || img.complete;
        }),
      null,
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  await settledAnimations(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
}

/** The pad of the demo waiter in `locale`, unlocked, with the first three products that can be sold in the order. */
async function padWithOrder(page: Page, locale: keyof typeof MESSAGES, shotLocked?: string): Promise<void> {
  const t = MESSAGES[locale];
  const who = await demoAccount("waiter");
  await openAs(page, who.api, `${locale}/pad/`, { device: who.device });
  await expect(lockHeading(page, { who: t.pad.who_title })).toBeVisible({ timeout: 30_000 });
  if (shotLocked) await capture(page, shotLocked);
  await typeCode(page, who.name, who.code, { unlock: t.pad.unlock, back: t.pad.back_to_names });
  await expect(keypadHeading(page, who.name)).toBeHidden({ timeout: 30_000 });
  const add = page.getByRole("tabpanel").getByRole("button", { name: locale === "am" ? /ን ጨምር፣/ : /^Add / });
  await expect(add.first()).toBeVisible({ timeout: 30_000 });
  for (const index of [0, 0, 1, 2]) await add.nth(index).click();
}

interface DemoUser {
  id: number;
  phone: string;
  roles: string[];
}

interface MenuEntry {
  item_id: number;
  station_id: number | null;
  available: string;
}

interface Stations {
  kitchen: number | null;
  bar: number | null;
  till: number | null;
}

interface DemoStations {
  device: string;
  /** a signed-in account of each role, on the capture tablet; the admin when the demo bakery has no one of that role */
  as: (role: "waiter" | "chef" | "barista" | "cashier") => Promise<Api>;
  admin: Api;
  stations: Stations;
  menu: MenuEntry[];
  tableIds: number[];
}

let demo: Promise<DemoStations> | null = null;

/** The demo bakery's accounts and stations, on a tablet enrolled for these captures; each station with a shift running. Once per worker. */
function demoStations(): Promise<DemoStations> {
  demo ??= (async () => {
    const phone = process.env.DEMO_ADMIN_PHONE ?? "";
    const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
    if (!phone || !password) throw new Error("DEMO_ADMIN_PHONE and DEMO_ADMIN_PASSWORD must be set (e2e.yml): the e2e job seeds the demo bakery.");
    const { api: signedIn } = await loginOnce(phone, password);
    const device = await freshDevice(signedIn, "screens-stations");
    const admin = signedIn.onDevice(device);
    const users = (await admin.get<{ data: DemoUser[] }>("/users")).data;
    const as = async (role: "waiter" | "chef" | "barista" | "cashier") => {
      const user = users.find((u) => u.roles.includes(role));
      if (!user) return admin;
      return (await loginOnce(user.phone, password)).api.onDevice(device);
    };
    const all = (await admin.get<{ data: { id: number; code: string }[] }>("/stations")).data;
    const first = (code: string) => all.filter((s) => s.code === code).sort((a, b) => a.id - b.id)[0]?.id ?? null;
    const stations = { kitchen: first("kitchen"), bar: first("bar"), till: first("till") };
    for (const id of [stations.kitchen, stations.bar, stations.till]) if (id !== null) await ensureOpenShift(admin, { id }).catch(() => undefined);
    const waiter = await as("waiter");
    const menu = (await waiter.get<{ items: MenuEntry[] }>("/menu")).items.filter((item) => !/^0(\.0+)?$/.test(item.available));
    const tables = await waiter.get<{ data: { id: number }[] } | { id: number }[]>("/dining-tables");
    const tableIds = (Array.isArray(tables) ? tables : tables.data).map((t) => t.id);
    return { device, as, admin, stations, menu, tableIds };
  })();
  demo.catch(() => (demo = null));
  return demo;
}

interface Sent {
  id: number;
  lines: { id: number }[];
}

/** The demo waiter sends an order of `count` different products made at `station` (any station when null), at the n-th table. */
async function send(d: DemoStations, station: number | null, count: number, table: number): Promise<Sent | null> {
  const items = d.menu.filter((item) => (station === null ? item.station_id !== null : item.station_id === station)).slice(0, count);
  if (items.length === 0) return null;
  const waiter = await d.as("waiter");
  const tableId = d.tableIds[table % Math.max(1, d.tableIds.length)];
  return waiter
    .post<Sent>("/orders", {
      client_uuid: randomUUID(),
      ...(tableId !== undefined ? { type: "dine_in", dining_table_id: tableId } : { type: "takeaway" }),
      send: true,
      lines: items.map((item) => ({ client_uuid: randomUUID(), item_id: item.item_id, qty: "1" })),
    })
    .catch(() => null);
}

/** A ticket in each column of a display: one new, one being made, one waiting for pickup. */
async function fillRail(d: DemoStations, station: number | null, worker: Api): Promise<void> {
  if (station === null) return;
  const sent = [await send(d, station, 2, 1), await send(d, station, 1, 2), await send(d, station, 1, 3)];
  for (const [index, order] of sent.entries()) {
    if (!order || index === 0) continue;
    for (const line of order.lines) {
      await worker.post(`/order-lines/${line.id}/accept`, {}).catch(() => undefined);
      if (index === 2) await worker.post(`/order-lines/${line.id}/ready`, {}).catch(() => undefined);
    }
  }
}

async function openDisplay(page: Page, d: DemoStations, kind: "kitchen" | "bar", locale: keyof typeof MESSAGES, worker: Api): Promise<void> {
  const t = MESSAGES[locale];
  await openAs(page, worker, `${locale}/kds/${kind}/`, { device: d.device });
  await expect(page.getByRole("heading", { level: 1, name: kind === "kitchen" ? t.kds.kitchen_title : t.kds.bar_title })).toBeVisible({ timeout: 30_000 });
  // the rail and the strip as the demo bakery has them: a capture is taken even if the seed left one empty (it is a picture, not a gate)
  await expect(page.getByRole("article").first())
    .toBeVisible({ timeout: 30_000 })
    .catch(() => undefined);
  await expect(page.getByRole("region", { name: t.stations.strip_title }).getByRole("listitem").first())
    .toBeVisible({ timeout: 15_000 })
    .catch(() => undefined);
}

/** The till of the demo bakery with the order of the most products chosen: its pay sheet open beside the waiting list. */
async function openTill(page: Page, d: DemoStations, locale: keyof typeof MESSAGES, cashier: Api): Promise<void> {
  const t = MESSAGES[locale];
  await openAs(page, cashier, `${locale}/till/`, { device: d.device });
  await expect(page.getByRole("heading", { level: 1, name: t.till.title })).toBeVisible({ timeout: 30_000 });
  const queue = page.getByRole("region", { name: t.till.queue_title });
  const cards = queue.getByRole("listitem");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  // the card whose stack shows the most thumbs, as the board's chosen one
  let best = 0;
  let most = -1;
  const count = await cards.count();
  for (let i = 0; i < count; i += 1) {
    const thumbs = await cards.nth(i).locator("img").count();
    if (thumbs > most) {
      most = thumbs;
      best = i;
    }
  }
  await cards.nth(best).getByRole("button").click();
  await expect(page.getByRole("dialog").getByRole("status", { name: t.till.amount_due })).toBeVisible({ timeout: 30_000 });
}

/** Chooses the pay sheet's second usable method (the first other than cash) and waits for it to be the pressed one. */
async function chooseMethod(page: Page): Promise<void> {
  const row = page.getByRole("dialog").getByRole("group").first();
  const methods = row.locator("button[aria-pressed]:enabled");
  await expect(methods.first()).toBeVisible({ timeout: 30_000 });
  await methods.nth(Math.min(1, (await methods.count()) - 1)).click();
  await expect(row.locator('button[aria-pressed="true"]')).toHaveCount(1);
}

/** The pay sheet keeps inside itself: nothing in it scrolls sideways, and every method card and field ends inside its padding. */
async function expectSheetFits(page: Page, name: string): Promise<void> {
  const fit = await page.getByRole("dialog").evaluate((sheet) => {
    // the sheet's content box ends where its one child (the sheet's container) does
    const inner = (sheet.firstElementChild ?? sheet).getBoundingClientRect().right;
    const edges = Array.from(sheet.querySelectorAll<HTMLElement>("button[aria-pressed], input"))
      .filter((element) => element.getBoundingClientRect().width > 1)
      .map((element) => ({ what: element.getAttribute("aria-label") ?? element.textContent?.trim() ?? element.id, right: element.getBoundingClientRect().right }));
    return { scroll: sheet.scrollWidth, client: sheet.clientWidth, inner, edges };
  });
  expect(fit.scroll, `${name}: the pay sheet scrolls sideways`).toBeLessThanOrEqual(fit.client);
  const past = fit.edges.filter(({ right }) => right > fit.inner + 0.5).map(({ what, right }) => `${what} (${Math.round(right)} > ${Math.round(fit.inner)})`);
  expect(past, `${name}: past the sheet's right edge`).toEqual([]);
}

/**
 * Brings the screen to its board's state and saves it as `name`, whatever happens on the way: a capture is a picture for review, not a
 * gate, so a step that cannot be done (the seed lacks a ticket, a key is not there) is noted on the test and the screen is saved as it is.
 */
async function shoot(page: Page, name: string, steps: () => Promise<void>): Promise<void> {
  try {
    await steps();
  } catch (error) {
    test.info().annotations.push({ type: "screen", description: `${name}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}` });
  }
  await capture(page, name).catch(() => undefined);
}

/** The demo admin's production board in `locale`, drawn: its four columns, a card in one of them and the product thumbs. */
async function openBoard(page: Page, locale: keyof typeof MESSAGES): Promise<void> {
  const t = MESSAGES[locale];
  const demo = await demoProduction();
  await openAs(page, demo.admin, `${locale}/production/`, { device: demo.device });
  await expect(page.getByRole("heading", { level: 1, name: t.production.title })).toBeVisible({ timeout: 30_000 });
  for (const column of ["col_requested", "col_in_progress", "col_pending_confirmation", "col_done_today"] as const) {
    await expect(page.getByRole("region", { name: t.production[column], exact: true })).toBeVisible({ timeout: 30_000 });
  }
  await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30_000 });
}

/** A decimal string moved by `step` whole units, never below zero (fixture figures only; quantities stay strings, ADR 0004). */
function moved(qty: string, step: number): string {
  const [whole, fraction = ""] = qty.split(".");
  const units = BigInt(whole) * BigInt(10_000) + BigInt(fraction.padEnd(4, "0").slice(0, 4));
  let next = units + BigInt(step) * BigInt(10_000);
  if (next < BigInt(0)) next = units + BigInt(2 * Math.abs(step)) * BigInt(10_000);
  const digits = next.toString().padStart(5, "0");
  return `${digits.slice(0, -4)}.${digits.slice(-4)}`;
}

interface CountRow {
  id: number;
  type: string;
  status: string;
  cash: unknown;
  lines: { item: { id: number }; expected_qty: string | null }[];
}

test.describe("screens", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: TABLET });

  test("the waiter pad (Pad board): locked, with an order, the tables sheet, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.en;
    await padWithOrder(page, "en", "pad-locked-1180x820-en");
    // a table from the sheet, as the board's "Table 7"
    await page.getByRole("button", { name: t.pad.change_table_aria }).click();
    const sheet = page.getByRole("dialog", { name: t.pad.tables });
    await expect(sheet.getByRole("button", { name: /^Table / }).first()).toBeVisible({ timeout: 30_000 });
    await capture(page, "pad-tables-1180x820-en", [t.pad.loading_menu]);
    await sheet.getByRole("button", { name: /^Table / }).first().click();
    await expect(sheet).toHaveCount(0);
    await capture(page, "pad-1180x820-en", [t.pad.loading_menu]);
    await page.getByRole("button", { name: /^My orders/ }).click();
    await expect(page.getByRole("dialog", { name: t.pad.orders_title })).toBeVisible();
    await capture(page, "pad-orders-1180x820-en", [t.pad.orders_loading]);
  });

  test("the waiter pad (Pad board) with an order, in am", async ({ page }) => {
    test.setTimeout(120_000);
    await padWithOrder(page, "am");
    await capture(page, "pad-1180x820-am", [MESSAGES.am.pad.loading_menu]);
  });

  test("the station top bar on the kitchen display, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const chef = await demoAccount("chef");
    await openAs(page, chef.api, "en/kds/kitchen/", { device: chef.device });
    await expect(page.getByRole("heading", { level: 1, name: "Kitchen" })).toBeVisible({ timeout: 30_000 });
    // the display loaded: its shift checked and its tickets read
    const loaded = [en.kds.loading, en.shifts.checking];
    await capture(page, "kds-kitchen-1180x820-en", loaded);
    // the bar's menus open: the screens and the person's (the dates' calendar and Sign out)
    await page.getByRole("button", { name: en.nav.main, exact: true }).click();
    await expect(page.getByRole("navigation", { name: en.nav.main })).toBeVisible();
    await capture(page, "kds-kitchen-screens-menu-1180x820-en", loaded);
  });

  test("the kitchen and bar displays (Kitchen board): New, Cooking and Ready, in en and am", async ({ page }) => {
    test.setTimeout(240_000);
    const d = await demoStations();
    const chef = await d.as("chef");
    const barista = await d.as("barista");
    await fillRail(d, d.stations.kitchen, chef).catch(() => undefined);
    await fillRail(d, d.stations.bar, barista).catch(() => undefined);

    await shoot(page, "kds-kitchen-1180x820-en", () => openDisplay(page, d, "kitchen", "en", chef));
    await shoot(page, "kds-kitchen-1180x820-am", () => openDisplay(page, d, "kitchen", "am", chef));
    await shoot(page, "kds-bar-1180x820-en", () => openDisplay(page, d, "bar", "en", barista));
  });

  test("the till (Till board): an order chosen with its pay sheet, the cash received and the change, in en and am", async ({ page }) => {
    test.setTimeout(240_000);
    const d = await demoStations();
    // the board's list: a few orders waiting, the chosen one with four products (three thumbs and +1)
    await send(d, null, 4, 4);
    await send(d, null, 2, 5);
    await send(d, null, 3, 6);
    const cashier = await d.as("cashier");
    const t = MESSAGES.en;

    await shoot(page, "till-1180x820-en", () => openTill(page, d, "en", cashier));
    await shoot(page, "till-cash-1180x820-en", async () => {
      const row = page.getByRole("dialog").getByRole("group").first();
      // the board's Received and Change: the smallest quick key that covers the bill, else the exact amount
      let pressed = false;
      for (const key of ["300", "500", "1,000"]) {
        const button = row.getByRole("button", { name: key, exact: true });
        if ((await button.count()) > 0 && (await button.isEnabled())) {
          await button.click();
          pressed = true;
          break;
        }
      }
      if (!pressed) await row.getByRole("button", { name: t.till.exact }).click();
      await expect(row).toContainText(t.till.change_label);
    });
    // a method other than cash chosen, at 1440 and 390 (Ramin 2026-11-10: a chosen card is charcoal, red reads as an error); on a phone
    // the sheet keeps inside itself, in en and am
    await shoot(page, "till-method-1440x900-en", async () => {
      await page.setViewportSize(DESKTOP);
      await chooseMethod(page);
    });
    await shoot(page, "till-method-390x844-en", () => page.setViewportSize(PHONE));
    await expectSheetFits(page, "till-method-390x844-en");
    await page.setViewportSize(TABLET);
    await shoot(page, "till-1180x820-am", () => openTill(page, d, "am", cashier));
    await shoot(page, "till-method-390x844-am", async () => {
      await page.setViewportSize(PHONE);
      await chooseMethod(page);
    });
    await expectSheetFits(page, "till-method-390x844-am");
    await page.setViewportSize(TABLET);
  });

  test("the production board (Production board): the board, a request card, New batch and the display case, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.en.production;
    const demo = await demoProduction();
    await openBoard(page, "en");
    await capture(page, "production-1180x820-en");

    // the request card in its panel beside the board: the admin's batch in the oven, opened on its Done form by the card's own action
    const card = page.getByRole("region", { name: /^Request card: / });
    const finish = demo.inOven ? page.getByRole("button", { name: `${t.action_finish}: ${demo.inOven.name_en}` }) : null;
    if (finish && (await finish.count()) > 0) await finish.click();
    else await page.getByRole("article").first().getByRole("button").first().click();
    await expect(card).toBeVisible();
    await capture(page, "production-card-1180x820-en");
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);

    await page.getByRole("button", { name: t.new_batch }).click();
    await expect(page.getByRole("dialog", { name: t.new_batch_title })).toBeVisible();
    await capture(page, "production-new-batch-1180x820-en");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: t.display_case }).click();
    await expect(page.getByRole("dialog", { name: t.display_case })).toBeVisible();
    await capture(page, "production-display-case-1180x820-en");
  });

  test("the production board (Production board), in am", async ({ page }) => {
    test.setTimeout(120_000);
    await openBoard(page, "am");
    await capture(page, "production-1180x820-am");
  });

  test("the count screen (the spec's primitives): a line that differs and one not counted yet, in en and am", async ({ page }) => {
    test.setTimeout(180_000);
    const demo = await demoProduction();
    const cakeRoom = demo.stations.find((s) => s.code === "cake_room");
    if (!cakeRoom) throw new Error("the demo bakery has no cake room");
    // the cake baker counts her station; the admin, who never counted, co-signs and approves when the shift is put back
    const baker = await demoPerson(demo, "cake_baker");
    let shiftId: number | null = null;
    try {
      // a count to show: the closing of the cake room's open shift, or the opening of a new one
      let shift = await currentShift(demo.admin, cakeRoom);
      if (shift?.status === "open") await baker.api.post(`/shifts/${shift.id}/close`, {});
      if (!shift) await baker.api.post(`/stations/${cakeRoom.id}/shifts/start`, { client_uuid: uuid() });
      shift = await currentShift(demo.admin, cakeRoom);
      if (!shift) throw new Error("the cake room has no running shift to count");
      shiftId = shift.id;

      // one line counted short (it needs a reason), one counted as expected, the rest not counted yet
      const counts = (await baker.api.get<{ data: CountRow[] }>(`/shifts/${shift.id}/counts`)).data;
      const count = counts.find((c) => c.status === "draft" && !c.cash && c.lines.length > 0);
      if (count) {
        const [short, same] = count.lines;
        const lines = [{ item_id: short.item.id, counted_qty: moved(short.expected_qty ?? "0", -1), confirm: true }];
        if (same) lines.push({ item_id: same.item.id, counted_qty: same.expected_qty ?? "0", confirm: true });
        await baker.api.put(`/stock-counts/${count.id}/lines`, { lines });
      }

      for (const locale of ["en", "am"] as const) {
        const t = MESSAGES[locale].counts;
        await openAs(page, baker.api, `${locale}/shifts/count/?shift=${shift.id}`, { device: demo.device });
        await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("button", { name: t.review_button })).toBeVisible({ timeout: 30_000 });
        await capture(page, `count-1180x820-${locale}`);
      }
    } finally {
      // the cake room's shift open again: the baker hands the counts in as they stand, the admin decides what waits, a carried start
      // (finishClosingCounts submits every draft of the shift, an opening's as well). Nothing after this capture needs the cake room, so a
      // failure here is said in the log rather than failing the screenshots.
      try {
        if (shiftId !== null) await finishClosingCounts(baker.api, shiftId);
        await resolvePendingCounts(demo.admin, cakeRoom);
        await ensureOpenShift(demo.admin, cakeRoom);
      } catch (error) {
        console.warn(`[screens] the cake room's shift was not put back: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });
});

// --- step 6.4a: the admin frame, Today, the catalog list --------------------------------------------------------------------------------

const DESKTOP = { width: 1440, height: 900 };
const PORTRAIT = { width: 820, height: 1180 };
const PHONE = { width: 390, height: 844 };

/** An admin page of the demo bakery as its admin sees it, on the captures' tablet, once its h1 shows. */
async function openAdmin(page: Page, path: string, heading: string): Promise<void> {
  const demo = await demoBakery();
  await openAs(page, demo.admin, path, { device: demo.device });
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible({ timeout: 30_000 });
}

test.describe("screens: admin", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  for (const locale of ["en", "am"] as const) {
    test(`admin Today (Admin board), in ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      const t = MESSAGES[locale];
      await openAdmin(page, `${locale}/admin/`, t.today.title);
      // the KPI row and the top sellers have answered (figures, or the line that says there are none yet), and the shifts card shows
      await expect(page.getByRole("group", { name: t.today.kpi_sales, exact: true })).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
      await expect(page.getByRole("region", { name: t.today.top_title }).locator("li, p").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("region", { name: t.today.shifts_title, exact: true })).toBeVisible();
      await capture(page, `today-1440x900-${locale}`);
    });
  }

  test("the catalog list (CatalogList board) as a table and as pad cards, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await openAdmin(page, "en/admin/catalog/", t.catalog.title);
    const table = page.getByRole("table", { name: t.catalog.items });
    // the first product's price has been read (the rows in view ask for theirs)
    await expect(table.getByRole("row").nth(1)).toContainText(/ETB|No price/, { timeout: 30_000 });
    await capture(page, "catalog-1440x900-en");

    await page.getByRole("button", { name: t.catalog.view_grid }).click();
    await expect(page).toHaveURL(/[?&]view=grid/);
    const grid = page.getByRole("region", { name: t.catalog.grid });
    await expect(grid.getByRole("listitem").first()).toContainText(/ETB/, { timeout: 30_000 });
    await capture(page, "catalog-grid-1440x900-en");

    // the drawer "Categories" opens (phase-6/new-item-page: "Add product" opens a page, captured in "screens: the new item page")
    await page.getByRole("button", { name: t.catalog.categories, exact: true }).click();
    const drawer = page.getByRole("dialog", { name: t.catalog.categories });
    await expect(drawer.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
    await capture(page, "catalog-categories-1440x900-en");
  });

  test("the Orders board in the admin frame, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await openAdmin(page, "en/admin/orders/", t.adminOrders.title);
    await expect(page.getByText(t.adminOrders.loading)).toHaveCount(0, { timeout: 30_000 });
    await capture(page, "orders-1440x900-en");
  });

  test("the admin sidebar as the drawer of an 820 px tablet held upright, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await page.setViewportSize(PORTRAIT);
    await openAdmin(page, "en/admin/", t.today.title);
    await capture(page, "today-820x1180-en");
    await page.getByRole("button", { name: t.admin.open_sections }).click();
    await expect(page.getByRole("dialog", { name: t.admin.sections })).toBeVisible();
    await capture(page, "admin-drawer-820x1180-en");
  });
});

// --- phase-6/new-item-page: adding a product or an ingredient is a page of its own --------------------------------------------------------

test.describe("screens: the new item page", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  /** The page as it stands at 1440 x 900 and at 390 x 844; `focusFirstError` brings the first field in error back into view at each size. */
  async function sizes(page: Page, name: string, locale: keyof typeof MESSAGES, focusFirstError = false): Promise<void> {
    for (const [size, viewport] of [["1440x900", DESKTOP], ["390x844", PHONE]] as const) {
      await page.setViewportSize(viewport);
      if (focusFirstError) await page.locator('form [aria-invalid="true"]').first().focus();
      else await page.evaluate(() => window.scrollTo(0, 0));
      await capture(page, `${name}-${size}-${locale}`);
      if (size === "390x844") {
        const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
      }
    }
    await page.setViewportSize(DESKTOP);
  }

  /** Chooses the unit whose code is `code` in the form's Unit list, once the units have loaded (exact: a recipe line has "Unit, line 1"). */
  async function chooseUnit(form: Locator, label: string, code: string): Promise<void> {
    const unit = form.getByLabel(label, { exact: true });
    const option = unit.getByRole("option", { name: new RegExp(`\\(${code}\\)$`) });
    await expect(option).toHaveCount(1, { timeout: 30_000 });
    await unit.selectOption(String(await option.getAttribute("value")));
  }

  for (const locale of ["en", "am"] as const) {
    test(`a product, an ingredient and a product with its errors, at 1440 x 900 and 390 x 844, in ${locale}`, async ({ page }) => {
      test.setTimeout(150_000);
      const c = MESSAGES[locale].catalog;
      const form = page.getByRole("form", { name: c.new.title_product });

      // a product, filled in as the admin would: the names, a category of the demo bakery's, pieces, made in batches, a price
      await openAdmin(page, `${locale}/admin/catalog/new/?kind=product`, c.new.title_product);
      await chooseUnit(form, c.field_unit, "pcs");
      await form.getByLabel(c.field_name_en).fill("Banana bread");
      await form.getByLabel(c.field_name_am).fill("የሙዝ ዳቦ");
      const category = form.getByLabel(c.field_category);
      if ((await category.getByRole("option").count()) > 1) await category.selectOption({ index: 1 });
      await form.getByRole("radio", { name: c.fulfilment_to_stock, exact: true }).check();
      // phase-6/new-item-recipe: made in batches, the recipe is optional; one batch of twelve, from one of the demo bakery's ingredients
      const r = MESSAGES[locale].recipe;
      const recipe = form.getByRole("region", { name: c.new.recipe_title });
      await recipe.getByLabel(c.new.yield_label).fill("12");
      await expect(recipe.getByLabel(r.field_ingredient.replace("{n}", "1")).getByRole("option")).not.toHaveCount(1, { timeout: 30_000 });
      await recipe.getByLabel(r.field_ingredient.replace("{n}", "1")).selectOption({ index: 1 });
      await recipe.getByLabel(r.field_qty.replace("{n}", "1")).fill("0.5");
      await form.getByRole("textbox", { name: c.new.price_label }).fill("85.00");
      await form.getByRole("textbox", { name: c.new.price_label }).blur();
      await sizes(page, "new-item-product", locale);
      if (locale === "en") {
        await form.getByText(c.new.more, { exact: true }).click();
        await capture(page, "new-item-product-full-1440x900-en", [], true);
        await form.getByRole("button", { name: c.new.new_category }).click();
        await expect(page.getByRole("dialog", { name: c.new.new_category })).toBeVisible();
        await capture(page, "new-item-category-1440x900-en");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: c.new.new_category })).toHaveCount(0);
      }

      // phase-6/new-item-recipe: a product made to order, with what goes into one (two lines), "For 1 pcs."
      await openAdmin(page, `${locale}/admin/catalog/new/?kind=product`, c.new.title_product);
      await chooseUnit(form, c.field_unit, "pcs");
      await form.getByLabel(c.field_name_en).fill("Chicken sandwich");
      await form.getByLabel(c.field_name_am).fill("የዶሮ ሳንድዊች");
      const sandwich = form.getByRole("region", { name: c.new.recipe_title });
      await expect(sandwich).toContainText(c.new.recipe_for_one.replace("{unit}", MESSAGES[locale].units.pcs));
      const firstIngredient = sandwich.getByLabel(r.field_ingredient.replace("{n}", "1"));
      await expect(firstIngredient.getByRole("option")).not.toHaveCount(1, { timeout: 30_000 });
      await firstIngredient.selectOption({ index: 1 });
      await sandwich.getByLabel(r.field_qty.replace("{n}", "1")).fill("0.2");
      await sandwich.getByRole("button", { name: r.add_line }).click();
      await sandwich.getByLabel(r.field_ingredient.replace("{n}", "2")).selectOption({ index: 2 });
      await sandwich.getByLabel(r.field_qty.replace("{n}", "2")).fill("1");
      await sandwich.getByLabel(r.field_qty.replace("{n}", "2")).blur();
      await sizes(page, "new-item-recipe", locale);

      // an ingredient: no "How it's sold", no price, no refunds, no recipe
      await openAdmin(page, `${locale}/admin/catalog/new/?kind=ingredient`, c.new.title_ingredient);
      const ingredient = page.getByRole("form", { name: c.new.title_ingredient });
      await chooseUnit(ingredient, c.field_unit, "kg");
      await ingredient.getByLabel(c.field_name_en).fill("Rye flour");
      await ingredient.getByLabel(c.field_name_am).fill("የአጃ ዱቄት");
      await ingredient.getByLabel(c.field_name_am).blur();
      await expect(ingredient.getByRole("radiogroup", { name: c.field_fulfilment })).toHaveCount(0);
      await expect(ingredient.getByRole("region", { name: c.new.recipe_title })).toHaveCount(0);
      await sizes(page, "new-item-ingredient", locale);

      // a product sent with nothing filled in but a price the page cannot read: its own checks, each under its field (made to order, the
      // default, so the recipe says it needs an ingredient)
      await openAdmin(page, `${locale}/admin/catalog/new/?kind=product`, c.new.title_product);
      await expect(form.getByLabel(c.field_unit, { exact: true }).getByRole("option", { name: /\(pcs\)$/ })).toHaveCount(1, { timeout: 30_000 });
      await form.getByRole("textbox", { name: c.new.price_label }).fill("12,5");
      await form.getByRole("button", { name: c.new.create_product }).click();
      await expect(page.getByRole("alert").filter({ hasText: c.new.check_fields })).toBeVisible();
      await expect(form.getByRole("region", { name: c.new.recipe_title })).toContainText(c.new.check_recipe_required);
      await sizes(page, "new-item-errors", locale, true);
    });
  }
});

// --- step 6.4c: the Sell and Make screens ---------------------------------------------------------------------------------------------

interface DemoPayment {
  id: number;
  order: { id: number } | null;
  receipt: unknown;
}

test.describe("screens: sell and make", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  test("the Orders board with a card's timeline open, and an order's record, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.en;
    await openAdmin(page, "en/admin/orders/", t.adminOrders.title);
    await expect(page.getByText(t.adminOrders.loading)).toHaveCount(0, { timeout: 30_000 });
    const open = page.getByRole("button", { name: /^Open order / });
    if ((await open.count()) > 0) {
      await open.first().click();
      await expect(page.getByRole("region", { name: /^Order .* timeline$/ })).toBeVisible();
      await capture(page, "orders-timeline-1440x900-en", [t.adminOrders.timeline_loading]);
    }

    // the record of an order the demo bakery was paid for, one with a receipt photo when there is one
    const demo = await demoBakery();
    const payments = (await demo.admin.get<{ data: DemoPayment[] }>("/payments")).data.filter((p) => p.order !== null);
    const paid = payments.find((p) => p.receipt !== null) ?? payments[0];
    test.skip(!paid, "the demo bakery has no paid order to show");
    await page.goto(`en/admin/orders/record/?id=${paid.order?.id}`);
    await expect(page.getByRole("heading", { level: 1, name: /^Order / })).toBeVisible({ timeout: 30_000 });
    await capture(page, "order-record-1440x900-en", [t.orderRecord.loading, t.orderRecord.payments_loading]);
  });

  for (const locale of ["en", "am"] as const) {
    test(`Payments, in ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      const t = MESSAGES[locale];
      await openAdmin(page, `${locale}/admin/payments/`, t.adminPayments.list.title);
      await capture(page, `payments-1440x900-${locale}`, [t.adminPayments.list.loading]);
    });

    test(`the stock list, in ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      const t = MESSAGES[locale];
      await openAdmin(page, `${locale}/admin/inventory/`, t.inventory.stock.title);
      await capture(page, `inventory-1440x900-${locale}`, [t.common.loading]);
    });
  }

  test("Payment methods, Reconciliation and Receipt settings, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.en;
    const sections = page.getByRole("navigation", { name: t.adminPayments.sections });
    await openAdmin(page, "en/admin/payments/channels/", t.adminPayments.channels.title);
    await capture(page, "payments-channels-1440x900-en", [t.common.loading]);
    await sections.getByRole("link", { name: t.adminPayments.nav.reconciliation, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.adminPayments.reconciliation.title })).toBeVisible({ timeout: 30_000 });
    await capture(page, "payments-reconciliation-1440x900-en", [t.adminPayments.reconciliation.loading]);
    await sections.getByRole("link", { name: t.adminPayments.nav.receipts, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.adminPayments.receipts.title })).toBeVisible({ timeout: 30_000 });
    await capture(page, "payments-receipts-1440x900-en", [t.common.loading]);
  });

  test("the ledger, purchases with one open, suppliers, transfers and reorder, in en", async ({ page }) => {
    test.setTimeout(150_000);
    const t = MESSAGES.en;
    const sections = page.getByRole("navigation", { name: t.inventory.sections });
    await openAdmin(page, "en/admin/inventory/ledger/", t.inventory.ledger.title);
    await capture(page, "inventory-ledger-1440x900-en", [t.common.loading]);

    await sections.getByRole("link", { name: t.inventory.nav.purchases, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.inventory.purchases.title })).toBeVisible({ timeout: 30_000 });
    await capture(page, "inventory-purchases-1440x900-en", [t.common.loading]);
    const open = page.getByRole("button", { name: /^Open purchase / });
    if ((await open.count()) > 0) {
      await open.first().click();
      await expect(page.getByRole("region", { name: /^Purchase / })).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await capture(page, "inventory-purchase-1440x900-en", [t.common.loading]);
    }

    await sections.getByRole("link", { name: t.inventory.nav.suppliers, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.inventory.suppliers.title })).toBeVisible({ timeout: 30_000 });
    await capture(page, "inventory-suppliers-1440x900-en", [t.common.loading]);

    await sections.getByRole("link", { name: t.inventory.nav.transfers, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.inventory.transfers.title })).toBeVisible({ timeout: 30_000 });
    // every status, so the demo's confirmed and rejected transfers show beside the requested ones
    await page.getByRole("group", { name: t.inventory.transfers.status }).getByRole("button", { name: t.inventory.transfers.all, exact: true }).click();
    await capture(page, "inventory-transfers-1440x900-en", [t.common.loading]);

    await sections.getByRole("link", { name: t.inventory.nav.reorder, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.inventory.reorder.title })).toBeVisible({ timeout: 30_000 });
    await capture(page, "inventory-reorder-1440x900-en", [t.common.loading]);
  });

  test("the planner, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await openAdmin(page, "en/admin/planner/", t.planner.title);
    await capture(page, "planner-1440x900-en", [t.common.loading]);
  });
});

// --- step 6.4d: the Team, Insight and System screens -------------------------------------------------------------------------------------
//
// As the demo bakery's admin at 1440 x 900, each in its loaded state: People and Devices; the Shifts overview, the roster and the history;
// the analytics overview and its Sales page; the audit log; System. People and the analytics overview in Amharic too. A step that cannot be
// done (the seed lacks a row) is noted and the screen is saved as it is (shoot).

test.describe("screens: team, insight and system", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  for (const locale of ["en", "am"] as const) {
    test(`People (the admin's table, form and stations), in ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      const t = MESSAGES[locale];
      await shoot(page, `people-1440x900-${locale}`, async () => {
        await openAdmin(page, `${locale}/admin/people/`, t.people.title);
        await expect(page.getByRole("table", { name: t.people.list }).getByRole("row").nth(1).getByRole("checkbox")).toBeVisible({ timeout: 30_000 });
      });
    });

    test(`the analytics overview (the KPI row, the share bars, the best sellers), in ${locale}`, async ({ page }) => {
      test.setTimeout(90_000);
      const t = MESSAGES[locale];
      await shoot(page, `analytics-1440x900-${locale}`, async () => {
        await openAdmin(page, `${locale}/admin/analytics/`, t.analytics.overview.title);
        await expect(page.getByRole("group", { name: t.analytics.kpi.revenue, exact: true })).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
      });
    });
  }

  test("Devices, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await shoot(page, "devices-1440x900-en", async () => {
      await openAdmin(page, "en/admin/people/devices/", t.devices.title);
      await expect(page.getByRole("table", { name: t.devices.list }).getByRole("row").nth(1)).toContainText(/\S/, { timeout: 30_000 });
      await expect(page.getByText(t.common.loading, { exact: true })).toHaveCount(0, { timeout: 30_000 });
    });
  });

  test("the Shifts overview, the roster and the history, in en", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.en;
    await shoot(page, "shifts-1440x900-en", async () => {
      await openAdmin(page, "en/admin/shifts/", t.counts.admin_title);
      await expect(page.getByRole("region", { name: t.adminShifts.setup.title }).getByText(t.adminShifts.setup.checking)).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByText(t.adminShifts.running.loading)).toHaveCount(0, { timeout: 30_000 });
    });
    await shoot(page, "shifts-roster-1440x900-en", async () => {
      await page.getByRole("navigation", { name: t.adminShifts.sections }).getByRole("link", { name: t.adminShifts.nav.roster, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: t.adminShifts.title_roster })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(t.adminShifts.roster.loading, { exact: true })).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByRole("table").first()).toBeVisible({ timeout: 30_000 });
    });
    await shoot(page, "shifts-history-1440x900-en", async () => {
      await page.getByRole("navigation", { name: t.adminShifts.sections }).getByRole("link", { name: t.adminShifts.nav.history, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: t.adminShifts.title_history })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("table", { name: t.adminShifts.history.shifts_title, exact: true }).getByRole("row").nth(1).getByRole("cell").first()).toContainText(/\d/, { timeout: 30_000 });
    });
  });

  test("the analytics Sales page (the line, its days, the hours), in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await shoot(page, "analytics-sales-1440x900-en", async () => {
      await openAdmin(page, "en/admin/analytics/sales/", t.analytics.sales.title);
      await expect(page.getByRole("region", { name: t.analytics.sales.hourly }).getByRole("status", { name: t.analytics.loading })).toHaveCount(0, { timeout: 30_000 });
    });
  });

  test("the audit log, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await shoot(page, "audit-1440x900-en", async () => {
      await openAdmin(page, "en/admin/audit/", t.audit.title);
      await expect(page.getByRole("table", { name: t.audit.list.table, exact: true }).getByRole("button", { name: /^Open entry / }).first()).toBeVisible({ timeout: 30_000 });
    });
  });

  test("System, in en", async ({ page }) => {
    test.setTimeout(90_000);
    const t = MESSAGES.en;
    await shoot(page, "system-1440x900-en", async () => {
      await openAdmin(page, "en/admin/system/", t.system.title);
      await expect(page.getByTestId("system-scheduler")).toBeVisible({ timeout: 30_000 });
    });
  });

  // The Phase 6 follow-up's Brand card (Admin > System): as a bakery that has set nothing sees it, then with a made-up name and the test
  // fixture as its logo, typed and uploaded through the card, so the sidebar's mark and name show them. Both sizes, both languages, no
  // sideways scroll at 390 and no serious axe finding; the demo bakery's brand is put back to nothing at the end, whatever happened.
  test("System's Brand card, unset and then set, at 1440 and 390, in en and am", async ({ page }) => {
    test.setTimeout(180_000);
    const demo = await demoBakery();
    const reset = async () => {
      await demo.admin.put("/brand", { name_en: null, name_am: null });
      await demo.admin.delete("/brand/logo");
    };
    const sizes = async (name: string) => {
      for (const [size, viewport] of [["1440x900", DESKTOP], ["390x844", PHONE]] as const) {
        await page.setViewportSize(viewport);
        await page.getByTestId("system-brand").scrollIntoViewIfNeeded();
        await capture(page, `${name}-${size}`);
        if (size === "390x844") {
          const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
          expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
        }
      }
      await page.setViewportSize(DESKTOP);
    };
    await reset();
    try {
      for (const locale of ["en", "am"] as const) {
        const t = MESSAGES[locale];
        await openAdmin(page, `${locale}/admin/system/`, t.system.title);
        const card = page.getByTestId("system-brand");
        await expect(card.getByText(t.system.brand.logo_default)).toBeVisible({ timeout: 30_000 });
        await sizes(`system-brand-${locale}`);
        await expectAccessible(page, `System > Brand (${locale})`);
      }

      const t = MESSAGES.en;
      await openAdmin(page, "en/admin/system/", t.system.title);
      const card = page.getByTestId("system-brand");
      await card.getByLabel(t.system.brand.name_en).fill("Corner Bakery");
      await card.getByLabel(t.system.brand.name_am).fill("የማዕዘን ዳቦ ቤት");
      await card.getByRole("button", { name: t.system.brand.save_name }).click();
      await expect(card.getByRole("status")).toHaveText(t.system.brand.saved_name, { timeout: 30_000 });
      await card.getByLabel(t.system.brand.upload_logo).setInputFiles(FIXTURE_PHOTO);
      await expect(card.getByRole("status")).toHaveText(t.system.brand.saved_logo, { timeout: 60_000 });
      // the sidebar now carries the bakery's name beside its logo
      await expect(page.getByRole("link", { name: "Corner Bakery" }).locator("img")).toBeVisible({ timeout: 30_000 });
      await sizes("system-brand-set-en");
      await expectAccessible(page, "System > Brand, set (en)");
    } finally {
      await reset();
    }
  });

  // The Ethiopian clock follow-up: System's Time card (how the clock reads, with examples across the day, and the international clock
  // beside it), the shift template form's Ethiopian time picker, and the Shifts overview in Amharic, whose times read "1:50 ጠዋት". The
  // international clock is turned on (12-hour) through the card and put back off at the end, whatever happened.
  test("System's Time card and the template time picker, off and with the 12-hour clock, at 1440 and 390, in en and am", async ({ page }) => {
    test.setTimeout(240_000);
    const demo = await demoBakery();
    const reset = () => demo.admin.put("/brand/clock", { clock_also: "none" });
    const sizes = async (name: string, what: Locator) => {
      for (const [size, viewport] of [["1440x900", DESKTOP], ["390x844", PHONE]] as const) {
        await page.setViewportSize(viewport);
        await what.scrollIntoViewIfNeeded();
        await capture(page, `${name}-${size}`);
        if (size === "390x844") {
          const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
          expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
        }
      }
      await page.setViewportSize(DESKTOP);
    };
    const templates = async (locale: keyof typeof MESSAGES) => {
      const t = MESSAGES[locale];
      await openAdmin(page, `${locale}/admin/shifts/templates/`, t.adminShifts.title_templates);
      const form = page.getByRole("region", { name: t.adminShifts.templates.new });
      await expect(form.getByRole("group", { name: t.adminShifts.templates.start }).getByLabel(t.adminShifts.templates.time_hour)).toBeVisible({ timeout: 30_000 });
      return form;
    };
    await reset();
    try {
      for (const locale of ["en", "am"] as const) {
        const t = MESSAGES[locale];
        await openAdmin(page, `${locale}/admin/system/`, t.system.title);
        const card = page.getByTestId("system-clock");
        // 07:00 reads 1:00 in the morning
        await expect(card.getByText(`1:00 ${locale === "am" ? "ጠዋት" : "morning"}`, { exact: true })).toBeVisible({ timeout: 30_000 });
        await sizes(`system-clock-${locale}`, card);
        await expectAccessible(page, `System > Time (${locale})`);

        const form = await templates(locale);
        // the form's default window, 06:00 to 14:00: 12 in the morning to 8 in the afternoon
        await expect(form.getByRole("group", { name: t.adminShifts.templates.start }).getByLabel(t.adminShifts.templates.time_hour)).toHaveValue("6");
        await sizes(`shifts-templates-${locale}`, form);
        await expectAccessible(page, `Shifts > Templates, the time picker (${locale})`);
      }

      const t = MESSAGES.en;
      await openAdmin(page, "en/admin/system/", t.system.title);
      const card = page.getByTestId("system-clock");
      await card.getByRole("button", { name: t.system.clock.also_h12, exact: true }).click();
      await expect(card.getByRole("status")).toHaveText(t.system.clock.saved_h12, { timeout: 30_000 });
      await expect(card.getByText("10:10 afternoon · 4:10 PM", { exact: true })).toBeVisible();
      await sizes("system-clock-h12-en", card);
      await expectAccessible(page, "System > Time, 12-hour on (en)");
      const form = await templates("en");
      await expect(form.getByText("International time: 6:00 AM")).toBeVisible();
      await sizes("shifts-templates-h12-en", form);

      await reset();
      await shoot(page, "shifts-1440x900-am", async () => {
        await openAdmin(page, "am/admin/shifts/", MESSAGES.am.counts.admin_title);
        await expect(page.getByRole("region", { name: MESSAGES.am.adminShifts.setup.title }).getByText(MESSAGES.am.adminShifts.setup.checking)).toHaveCount(0, { timeout: 30_000 });
        await expect(page.getByText(MESSAGES.am.adminShifts.running.loading)).toHaveCount(0, { timeout: 30_000 });
      });
    } finally {
      await reset();
    }
  });
});

// Step 6.4b: the product page (ProductPhoto.dc.html and PhotoStates.dc.html) at 1440 x 900, an admin's size. A demo product with its demo
// photo, in en and am; the framing step, the fixture chosen through "Replace", zoomed to 1.2x and dragged, then cancelled so the demo photo
// stays; and a second demo product without its photo (removed here, put back after from its own large rendition): the empty dropzone, and
// a refusal under the card (a GIF dropped on it).
interface DemoProduct {
  id: number;
  name_en: string;
  name_am: string;
  image: { large: string } | null;
}

async function demoProduct(name: string): Promise<{ demo: DemoBakery; product: DemoProduct }> {
  const demo = await demoBakery();
  const products = (await demo.admin.get<{ data: DemoProduct[] }>("/items", { kind: "product" })).data;
  const product = products.find((p) => p.name_en === name) ?? products.find((p) => p.image !== null) ?? products[0];
  if (!product) throw new Error("the demo bakery has no product");
  return { demo, product };
}

async function openProduct(page: Page, demo: DemoBakery, product: DemoProduct, locale: keyof typeof MESSAGES): Promise<void> {
  const t = MESSAGES[locale];
  // the stock chip and the preview's card come from the pad's menu: the capture waits for its answer
  const menu = page.waitForResponse((response) => response.url().includes("/api/v1/menu"), { timeout: 30_000 }).catch(() => undefined);
  await openAs(page, demo.admin, `${locale}/admin/catalog/?item=${product.id}`, { device: demo.device });
  await expect(page.getByRole("heading", { level: 1, name: locale === "am" ? product.name_am : product.name_en })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(t.common.loading, { exact: true })).toHaveCount(0, { timeout: 30_000 });
  await menu;
}

test.describe("screens: the product page", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  test("the product page (ProductPhoto board): with its photo in en and am, and the framing step", async ({ page }) => {
    test.setTimeout(180_000);
    const { demo, product } = await demoProduct("Croissant");
    const card = page.getByRole("region", { name: en.photo.title, exact: true });
    await shoot(page, "product-photo-1440x900-en", async () => {
      await openProduct(page, demo, product, "en");
      await expect(card.getByRole("img", { name: product.name_en })).toBeVisible({ timeout: 15_000 });
    });
    await shoot(page, "product-photo-1440x900-am", async () => {
      await openProduct(page, demo, product, "am");
      await expect(page.getByRole("region", { name: am.photo.title, exact: true }).getByRole("img", { name: product.name_am })).toBeVisible({ timeout: 15_000 });
    });
    await shoot(page, "product-framing-1440x900-en", async () => {
      await openProduct(page, demo, product, "en");
      const chooser = page.waitForEvent("filechooser");
      await card.getByRole("button", { name: en.photo.replace }).click();
      await (await chooser).setFiles(FIXTURE_PHOTO);
      const slider = card.getByRole("slider", { name: en.photo.zoom });
      await expect(slider).toBeVisible({ timeout: 15_000 });
      await slider.focus();
      for (let i = 0; i < 20; i += 1) await slider.press("ArrowRight");
      const frame = card.getByRole("group", { name: en.photo.frame_label });
      const box = await frame.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2 - 30, { steps: 5 });
        await page.mouse.up();
      }
      await frame.focus();
    });
    // the whole framing step, as the board draws it: the preview and the buttons under the frame
    await capture(page, "product-framing-page-1440x900-en", [], true).catch(() => undefined);
    // cancelled: the demo photo stays as it was
    await card.getByRole("button", { name: en.photo.cancel }).click().catch(() => undefined);
  });

  test("the product page (PhotoStates board): no photo yet, and a refusal under the card", async ({ page }) => {
    test.setTimeout(180_000);
    const { demo, product } = await demoProduct("Bottled water 0.5 L");
    const large = product.image ? Buffer.from(await (await fetch(`${demo.admin.origin}${product.image.large}`)).arrayBuffer()) : null;
    await demo.admin.delete(`/items/${product.id}/image`);
    try {
      const card = page.getByRole("region", { name: en.photo.title, exact: true });
      const zone = card.getByTestId("photo-dropzone");
      await shoot(page, "product-empty-1440x900-en", async () => {
        await openProduct(page, demo, product, "en");
        await expect(zone).toBeVisible({ timeout: 15_000 });
      });
      await shoot(page, "product-refusal-1440x900-en", async () => {
        await dropFile(zone, { name: "counter.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a", "binary") });
        await expect(card.getByRole("alert")).toBeVisible();
      });
    } finally {
      if (large) {
        const form = new FormData();
        form.append("photo", new Blob([large], { type: "image/webp" }), "large.webp");
        form.append("client_uuid", randomUUID());
        await demo.admin.postForm(`/items/${product.id}/image`, form).catch(() => undefined);
      }
    }
  });

  // phase-6/recipe-editor-layout: the "Recipe and cost" drawer at 1440 x 900 and at 390 x 844, in English and in Amharic. A product made to
  // order with no recipe (created here, switched off after): the drawer's top with "No recipe yet", then its first version with two lines
  // typed (nothing is saved); and a demo product made to order whose recipe is in use: the form that publishes its next version, filled from
  // it. The lines are laid out by the drawer's own width, so the narrow drawer of a wide screen draws them as cards, as a phone does. At the
  // phone's width neither the page nor the drawer scrolls sideways.
  for (const locale of ["en", "am"] as const) {
    test(`the recipe drawer: no recipe yet with two lines typed, and a recipe in use, at 1440 x 900 and 390 x 844, in ${locale}`, async ({ page }) => {
      test.setTimeout(180_000);
      const t = MESSAGES[locale];
      const demo = await demoBakery();
      const unit = await unitLookup(demo.admin);
      const tag = randomUUID().slice(0, 6);
      const created = await demo.admin.post<{ id: number }>("/items", { kind: "product", fulfilment: "to_order", name_en: `Chicken wrap ${tag}`, name_am: `የዶሮ ጥቅልል ${tag}`, unit_id: unit("pcs") });
      const drawer = page.getByRole("dialog", { name: t.product.recipe });

      /** The drawer as it stands at both sizes, `into` scrolled into view (else its top), with the sideways check at the phone's width. */
      async function drawerSizes(name: string, into?: Locator): Promise<void> {
        for (const [size, viewport] of [["1440x900", DESKTOP], ["390x844", PHONE]] as const) {
          await page.setViewportSize(viewport);
          if (into) await into.scrollIntoViewIfNeeded();
          else await drawer.evaluate((element) => element.scrollTo(0, 0));
          await capture(page, `${name}-${size}-${locale}`);
          if (size === "390x844") {
            const widths = await drawer.evaluate((element) => ({ drawer: element.scrollWidth - element.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
            expect(widths, `${name} at 390 x 844 scrolls sideways`).toEqual({ drawer: 0, page: 0 });
          }
        }
        await page.setViewportSize(DESKTOP);
      }

      try {
        await openProduct(page, demo, { id: created.id, name_en: `Chicken wrap ${tag}`, name_am: `የዶሮ ጥቅልል ${tag}`, image: null }, locale);
        await page.getByRole("button", { name: t.product.recipe }).click();
        await expect(drawer.getByText(t.recipe.no_recipe_title, { exact: true })).toBeVisible({ timeout: 15_000 });
        await expect(drawer.getByRole("button", { name: t.recipe.set_price })).toBeVisible();
        const form = drawer.getByRole("region", { name: t.recipe.first_title });
        const first = form.getByLabel(t.recipe.field_ingredient.replace("{n}", "1"), { exact: true });
        await expect(first.getByRole("option")).not.toHaveCount(1, { timeout: 30_000 });
        await first.selectOption({ index: 1 });
        await form.getByLabel(t.recipe.field_qty.replace("{n}", "1"), { exact: true }).fill("0.15");
        await form.getByRole("button", { name: t.recipe.add_line }).click();
        await form.getByLabel(t.recipe.field_ingredient.replace("{n}", "2"), { exact: true }).selectOption({ index: 2 });
        await form.getByLabel(t.recipe.field_qty.replace("{n}", "2"), { exact: true }).fill("1");
        await form.getByLabel(t.recipe.field_qty.replace("{n}", "2"), { exact: true }).blur();
        await drawerSizes("product-recipe-new");
        await drawerSizes("product-recipe-lines", form.getByRole("group", { name: t.recipe.lines }));
        await expectAccessible(page, `${locale}/admin/catalog/?item (the recipe drawer, no recipe yet, two lines typed)`);
      } finally {
        await demo.admin.patch(`/items/${created.id}`, { is_active: false }).catch(() => undefined);
      }

      const products = (await demo.admin.get<{ data: (DemoProduct & { fulfilment: string })[] }>("/items", { kind: "product" })).data;
      const made = products.find((p) => p.fulfilment === "to_order" && p.id !== created.id && !p.name_en.startsWith("Chicken wrap"));
      if (!made) throw new Error("the demo bakery has no product made to order");
      await openProduct(page, demo, made, locale);
      await page.getByRole("button", { name: t.product.recipe }).click();
      const publish = drawer.getByRole("region", { name: t.recipe.publish_title });
      await expect(publish.getByLabel(t.recipe.field_ingredient.replace("{n}", "1"), { exact: true })).toHaveValue(/\d+/, { timeout: 15_000 });
      await drawerSizes("product-recipe-publish", publish);
    });
  }
});

// --- phase-6/shift-strip: the shift's prompt under the bar, covering nothing ---------------------------------------------------------------

test.describe("screens: the shift's strip", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: TABLET });

  /** The page as it stands, at the tablet's size and at the phone's, as <name>-<size>-<locale>.png. */
  async function both(page: Page, name: string, locale: keyof typeof MESSAGES = "en"): Promise<void> {
    await page.setViewportSize(TABLET);
    await capture(page, `${name}-1180x820-${locale}`);
    await page.setViewportSize(PHONE);
    await capture(page, `${name}-390x844-${locale}`);
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
    await page.setViewportSize(TABLET);
  }

  /** What the page reads after its first paint has come, so the picture is of the screen at work: `what` shows, or the capture goes on without it. */
  async function settled(what: Locator): Promise<void> {
    await expect(what).toBeVisible({ timeout: 30_000 }).catch(() => undefined);
  }

  test("the till: no shift, a count in progress and the shift open, with the panel closed and open, at 1180 x 820 and 390 x 844", async ({ page }) => {
    test.setTimeout(240_000);
    const t = MESSAGES.en.shifts;
    const d = await demoStations();
    if (d.stations.till === null) throw new Error("the demo bakery has no till");
    const till = { id: d.stations.till };
    const cashier = await d.as("cashier");
    const toggle = page.getByRole("region", { name: t.region, exact: true }).locator("button[data-shift-toggle]");
    const strip = page.getByTestId("shift-strip");
    try {
      await settleStation(d.admin, till);
      await resolvePendingCounts(d.admin, till);
      await openAs(page, cashier, "en/till/", { device: d.device });
      await expect(strip).toContainText(t.idle, { timeout: 30_000 });
      await settled(page.getByRole("region", { name: MESSAGES.en.till.queue_title }).locator("img").first());
      await both(page, "till-no-shift");
      await toggle.click();
      await both(page, "till-no-shift-panel");
      await page.keyboard.press("Escape");

      await strip.getByRole("button", { name: t.start, exact: true }).click();
      await expect(strip).toContainText(t.opening, { timeout: 15_000 });
      await both(page, "till-count");
      await toggle.click();
      await both(page, "till-count-panel");
      await page.keyboard.press("Escape");

      await ensureOpenShift(d.admin, till);
      await expect(strip).toBeHidden({ timeout: 30_000 });
      await both(page, "till-shift-open");
      await toggle.click();
      await both(page, "till-shift-open-panel");
    } finally {
      await ensureOpenShift(d.admin, till);
    }
  });

  test("the till in Amharic: the strip with no shift, at 1180 x 820 and 390 x 844", async ({ page }) => {
    test.setTimeout(120_000);
    const t = MESSAGES.am.shifts;
    const d = await demoStations();
    if (d.stations.till === null) throw new Error("the demo bakery has no till");
    const till = { id: d.stations.till };
    const cashier = await d.as("cashier");
    try {
      await settleStation(d.admin, till);
      await resolvePendingCounts(d.admin, till);
      await openAs(page, cashier, "am/till/", { device: d.device });
      await expect(page.getByTestId("shift-strip")).toContainText(t.idle, { timeout: 30_000 });
      await settled(page.getByRole("region", { name: MESSAGES.am.till.queue_title }).locator("img").first());
      await both(page, "till-no-shift", "am");
    } finally {
      await ensureOpenShift(d.admin, till);
    }
  });

  test("the kitchen display at night: the strip, a refusal in it and the panel, in en, and the strip in am", async ({ page }) => {
    test.setTimeout(240_000);
    const d = await demoStations();
    if (d.stations.kitchen === null) throw new Error("the demo bakery has no kitchen");
    const kitchen = { id: d.stations.kitchen };
    const chef = await d.as("chef");
    const strip = page.getByTestId("shift-strip");
    const said = "No shift is open at this station. Start a shift here before moving its stock.";
    try {
      await settleStation(d.admin, kitchen);
      await resolvePendingCounts(d.admin, kitchen);
      await openDisplay(page, d, "kitchen", "am", chef);
      await expect(strip).toContainText(MESSAGES.am.shifts.idle, { timeout: 30_000 });
      await capture(page, "kds-kitchen-strip-1180x820-am");

      await openDisplay(page, d, "kitchen", "en", chef);
      await expect(strip).toContainText(MESSAGES.en.shifts.idle, { timeout: 30_000 });
      await both(page, "kds-kitchen-strip");

      await page.route("**/stock-strip*", (route) =>
        route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ message_key: "inventory.shift.required", message_en: said, message_am: said, station_id: kitchen.id, location_id: null }),
        }),
      );
      await page.reload();
      await expect(strip).toContainText(said, { timeout: 30_000 });
      await settled(page.getByRole("article").first());
      await both(page, "kds-kitchen-strip-refusal");
      await strip.getByRole("button", { name: MESSAGES.en.shifts.strip_more, exact: true }).click();
      await both(page, "kds-kitchen-strip-panel");
    } finally {
      await page.unroute("**/stock-strip*");
      await ensureOpenShift(d.admin, kitchen);
    }
  });

  test("the production board: the strip above its columns, as the cake baker with no shift, in en", async ({ page }) => {
    test.setTimeout(180_000);
    const t = MESSAGES.en;
    const demo = await demoProduction();
    const cakeRoom = demo.stations.find((s) => s.code === "cake_room");
    if (!cakeRoom) throw new Error("the demo bakery has no cake room");
    const baker = await demoPerson(demo, "cake_baker");
    try {
      // the cake baker counts the closing, so the admin can co-sign it (the cake room's counts need a second person)
      await settleStation(demo.admin, cakeRoom, baker.api);
      await resolvePendingCounts(demo.admin, cakeRoom);
      await openAs(page, baker.api, "en/production/", { device: demo.device });
      await expect(page.getByRole("heading", { level: 1, name: t.production.title })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("shift-strip")).toContainText(t.shifts.idle, { timeout: 30_000 });
      await settled(page.getByRole("article").first().locator("img").first());
      await both(page, "production-strip");
    } finally {
      await ensureOpenShift(demo.admin, cakeRoom);
    }
  });
});

// --- Phase 6 follow-up: Admin > Tables ---------------------------------------------------------------------------------------------------

test.describe("screens: Admin > Tables", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  /** The page as it stands at the admin's 1440 x 900 and at the phone's 390 x 844; at the phone's width it must not scroll sideways. */
  async function laptopAndPhone(page: Page, name: string, locale: keyof typeof MESSAGES): Promise<void> {
    const loading = [MESSAGES[locale].tables.loading];
    await page.setViewportSize(DESKTOP);
    await capture(page, `${name}-1440x900-${locale}`, loading);
    await page.setViewportSize(PHONE);
    await capture(page, `${name}-390x844-${locale}`, loading);
    const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
    await page.setViewportSize(DESKTOP);
  }

  for (const locale of ["en", "am"] as const) {
    test(`Tables: the grid, a table's drawer, a new table refused and Add several, at 1440 x 900 and 390 x 844, in ${locale}`, async ({ page }) => {
      test.setTimeout(120_000);
      const t = MESSAGES[locale].tables;
      await openAdmin(page, `${locale}/admin/tables/`, t.title);
      const cards = page.getByRole("article");
      await expect(cards.first()).toBeVisible({ timeout: 30_000 });
      await laptopAndPhone(page, "tables", locale);

      // a table's drawer, as Edit opens it: the code fixed, the names, the seats and the order
      await cards.first().getByRole("button", { name: around(t.edit_named) }).click();
      await expect(page.getByRole("dialog", { name: around(t.edit_title) })).toBeVisible();
      await laptopAndPhone(page, "tables-edit", locale);
      await page.keyboard.press("Escape");

      // "Add table" with the code of a table there is: the API's refusal under the Code field (nothing is written)
      await page.getByRole("button", { name: t.add, exact: true }).first().click();
      const form = page.getByRole("dialog", { name: t.new_title });
      await expect(form).toBeVisible();
      const taken = (await cards.first().getByRole("heading").textContent())?.trim() ?? "T1";
      await form.getByLabel(t.field_code, { exact: true }).fill(taken);
      await form.getByLabel(t.field_name_en).fill("Table 1");
      await form.getByLabel(t.field_name_am).fill("ጠረጴዛ 1");
      await form.getByRole("button", { name: t.save_new, exact: true }).click();
      await expect(form.getByText(locale === "en" ? /already has this code/ : /ይህ ኮድ አለው/).first()).toBeVisible({ timeout: 30_000 });
      await laptopAndPhone(page, "tables-new-refused", locale);
      await page.keyboard.press("Escape");

      // "Add several": the range after the tables there are, with its preview
      await page.getByRole("button", { name: t.add_several, exact: true }).click();
      await expect(page.getByRole("dialog", { name: t.several_title })).toBeVisible();
      await laptopAndPhone(page, "tables-several", locale);
    });
  }
});

/** A name built from a message around its one placeholder ("Edit table {code}"), whatever fills it. */
function around(message: string): RegExp {
  const [before, after = ""] = message.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${before}.*${after}$`);
}

// --- phase-6/explain: the screens that explain themselves ---------------------------------------------------------------------------------
//
// The explain-itself follow-up (Ramin 2026-11-10: shifts are hard to understand, why someone must wait, what "Ad hoc" and "Review" mean,
// "Days not built"): the Shifts overview with "How shifts work", a count of the cake room waiting for its co-signature (the cake baker hands
// it in; the cake room needs a second person) and that count's "?" open; its review page with "What happens when you co-sign"; and the
// analytics overview, where today alone is a calm blue line. At 1440 x 900 and 390 x 844, in English and in Amharic; at the phone's width the
// page must not scroll sideways, and axe runs with the "?" open. The admin co-signs the count afterwards and the cake room's shift is open
// again, whatever happened.

test.describe("screens: the explain-itself help", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  test("the Shifts overview, a count waiting for its co-signature and its review, and analytics, at 1440 and 390, in en and am", async ({ page }) => {
    test.setTimeout(300_000);
    const demo = await demoProduction();
    const cakeRoom = demo.stations.find((s) => s.code === "cake_room");
    if (!cakeRoom) throw new Error("the demo bakery has no cake room");
    const baker = await demoPerson(demo, "cake_baker");
    // `shown`, when given, is scrolled into view at each size (the open "?" card sat below the fold at 390 once the page reflowed)
    const sizes = async (name: string, shown?: Locator) => {
      for (const [size, viewport] of [["1440x900", DESKTOP], ["390x844", PHONE]] as const) {
        await page.setViewportSize(viewport);
        if (shown) await shown.scrollIntoViewIfNeeded();
        await capture(page, `${name}-${size}`);
        if (size === "390x844") {
          const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
          expect(scroll, `${name} at 390 x 844 scrolls sideways`).toBeLessThanOrEqual(client);
        }
      }
      await page.setViewportSize(DESKTOP);
    };
    // the admin, who never counted these, co-signs; a count that differs in nothing is approved by the co-signature itself, so the queue is
    // read again and only what still waits for approval is approved (resolvePendingCounts approves every row it co-signed)
    const queue = async () => (await demo.admin.get<{ data: { id: number; status: string }[] }>("/stock-counts", { station_id: cakeRoom.id })).data;
    const resolve = async () => {
      for (const row of await queue()) if (row.status === "awaiting_cosign") await demo.admin.post(`/stock-counts/${row.id}/cosign`, {});
      for (const row of await queue()) if (row.status === "pending_approval") await demo.admin.post(`/stock-counts/${row.id}/approve`, {});
    };
    try {
      // a count to wait for: the cake room's shift closed (or a new one started) and its counts handed in as they stand by the cake baker
      await resolve();
      let shift = await currentShift(demo.admin, cakeRoom);
      if (shift?.status === "open") await baker.api.post(`/shifts/${shift.id}/close`, {});
      if (!shift) await baker.api.post(`/stations/${cakeRoom.id}/shifts/start`, { client_uuid: uuid() });
      shift = await currentShift(demo.admin, cakeRoom);
      if (!shift) throw new Error("the cake room has no running shift to count");
      await finishClosingCounts(baker.api, shift.id);

      for (const locale of ["en", "am"] as const) {
        const t = MESSAGES[locale];
        await openAdmin(page, `${locale}/admin/shifts/`, t.counts.admin_title);
        await expect(page.getByRole("region", { name: t.adminShifts.how.title, exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText(t.adminShifts.running.loading)).toHaveCount(0, { timeout: 30_000 });
        const review = page.getByRole("link", { name: t.counts.review_cosign }).first();
        await expect(review).toBeVisible({ timeout: 30_000 });
        await sizes(`explain-shifts-${locale}`);

        // the waiting chip's "?" open, by the count
        const tip = page.getByRole("button", { name: t.counts.chip_cosign_label, exact: true }).first();
        await tip.scrollIntoViewIfNeeded();
        await tip.click();
        await expect(tip).toHaveAttribute("aria-expanded", "true");
        const note = page.getByRole("note", { name: t.counts.chip_cosign_label });
        await expect(note).toBeVisible();
        await sizes(`explain-shifts-tip-${locale}`, note);
        // the card is still open after the resizes; Esc closes it and gives the focus back
        await expectAccessible(page, `Shifts overview with a "?" open (${locale})`);
        await page.keyboard.press("Escape");
        await expect(tip).toHaveAttribute("aria-expanded", "false");
        await expect(tip).toBeFocused();

        await review.click();
        await expect(page.getByText(t.counts.cosign_note_title, { exact: true })).toBeVisible({ timeout: 30_000 });
        await page.getByText(t.counts.cosign_note_title, { exact: true }).scrollIntoViewIfNeeded();
        await sizes(`explain-review-${locale}`);
        await expectAccessible(page, `the review of a count waiting for its co-signature (${locale})`);

        await openAdmin(page, `${locale}/admin/analytics/`, t.analytics.overview.title);
        await expect(page.getByRole("group", { name: t.analytics.kpi.revenue, exact: true })).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
        const notCalculated = page.getByRole("region", { name: t.analytics.stale.title, exact: true });
        // the days' freshness answers after the figures: give the notice a moment to arrive before deciding it is not there
        await notCalculated.waitFor({ timeout: 10_000 }).catch(() => undefined);
        let staleNote: Locator | undefined;
        if ((await notCalculated.count()) > 0) {
          await notCalculated.getByRole("button", { name: t.analytics.stale.help_label, exact: true }).click();
          staleNote = page.getByRole("note", { name: t.analytics.stale.help_label });
          await expect(staleNote).toBeVisible();
        }
        await sizes(`explain-analytics-${locale}`, staleNote);
        await expectAccessible(page, `analytics with the days not calculated (${locale})`);
      }
    } finally {
      try {
        await resolve();
        await ensureOpenShift(demo.admin, cakeRoom);
      } catch (error) {
        console.warn(`[screens] the cake room's shift was not put back: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });
});

// --- phase-6/production-board -------------------------------------------------------------------------------------------------------------

// The production board redrawn (Ramin 2026-11-10: "too basic"): the summary strip, the tinted column heads with their steps and help lines,
// the cards with their edges, photos and one charcoal action, at 1440 x 900; at 390 x 844 the columns as tabs: Requested, Baking and To
// check. The admin's batch in the oven is shown as if it had been started six days ago, from an aged copy of the board's answer
// (page.route), so the stale warning is drawn without leaving a stale batch on the bakery's board. At the phone's width the page must not
// scroll sideways, and the phone's board passes axe. The "?" of Pending confirmation (who checks, what Confirm and Send back do; Ramin
// 2026-11-11) is drawn open at 1440 and in the phone's To check tab, scrolled into view, and must stay inside the window.

/** Opens the "?" by a column's heading, scrolls its card into view and returns the button (to close it with Esc afterwards). */
async function openColumnTip(page: Page, locale: keyof typeof MESSAGES, column: "pending_confirmation"): Promise<Locator> {
  const t = MESSAGES[locale].production;
  const label = t.tip_label.replace("{column}", t[`col_${column}`]);
  const region = page.getByRole("region", { name: t[`col_${column}`], exact: true });
  const tip = region.getByRole("button", { name: label, exact: true });
  await tip.scrollIntoViewIfNeeded();
  await tip.click();
  await expect(tip).toHaveAttribute("aria-expanded", "true");
  const note = region.getByRole("note", { name: label });
  await expect(note).toBeVisible();
  await expect(note).toContainText(t[`tip_${column}`].slice(0, 20));
  await note.scrollIntoViewIfNeeded();
  // the card stays 16 px inside the window
  const box = await note.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  if (!box) throw new Error("the column's help card has no box");
  expect(box.x, `the ${column} help card starts outside the window`).toBeGreaterThanOrEqual(15);
  expect(box.x + box.width, `the ${column} help card ends outside the window`).toBeLessThanOrEqual(width - 15);
  return tip;
}

/** The board's answers with the batch of request `id` started six days ago (no ETag, so every look is a full answer). */
async function ageBatch(page: Page, id: number): Promise<void> {
  await page.route(
    (url) => url.pathname.endsWith("/production/requests") && url.searchParams.get("view") === "board",
    async (route) => {
      const headers = { ...route.request().headers() };
      delete headers["if-none-match"];
      const response = await route.fetch({ headers });
      const body = (await response.json()) as { data: { id: number; batch: { started_at: string } | null }[] };
      const aged = new Date(Date.now() - 6 * 86_400_000 - 3_600_000).toISOString();
      for (const request of body.data) if (request.id === id && request.batch) request.batch.started_at = aged;
      const answer = { ...response.headers() };
      delete answer.etag;
      delete answer["content-length"];
      delete answer["content-encoding"];
      await route.fulfill({ status: 200, headers: answer, body: JSON.stringify(body) });
    },
  );
}

test.describe("screens: the production board", () => {
  test.skip(live, "CI only: the captures read the seeded demo bakery");
  test.use({ viewport: DESKTOP });

  for (const locale of ["en", "am"] as const) {
    test(`the board with its column heads and a stale batch at 1440 x 900, and its tabs at 390 x 844, in ${locale}`, async ({ page }) => {
      test.setTimeout(150_000);
      const t = MESSAGES[locale].production;
      const demo = await demoProduction();
      if (demo.inOven) await ageBatch(page, demo.inOven.id);
      await openBoard(page, locale);
      // each step is named once, in its column head (the summary strip that repeated them is gone, phase-6/board-drag)
      for (const column of ["requested", "in_progress", "pending_confirmation", "done_today"] as const) {
        await expect(page.getByRole("heading", { level: 2, name: t[`col_${column}`], exact: true })).toHaveCount(1);
      }
      if (demo.inOven) await expect(page.getByText(locale === "en" ? "Started 6 days ago" : "ከ6 ቀናት በፊት ተጀምሯል")).toBeVisible({ timeout: 30_000 });
      await capture(page, `production-board-1440x900-${locale}`);
      const deskTip = await openColumnTip(page, locale, "pending_confirmation");
      await capture(page, `production-board-tip-1440x900-${locale}`);
      await page.keyboard.press("Escape");
      await expect(deskTip).toHaveAttribute("aria-expanded", "false");
      await page.evaluate(() => window.scrollTo(0, 0));

      await page.setViewportSize(PHONE);
      const tabs = page.getByRole("tablist", { name: t.tabs });
      await expect(tabs).toBeVisible();
      for (const [column, shot] of [
        ["requested", "production-board-390x844"],
        ["in_progress", "production-board-baking-390x844"],
        ["pending_confirmation", "production-board-check-390x844"],
      ] as const) {
        await tabs.getByRole("tab", { name: new RegExp(t[`tab_${column}`]) }).click();
        await expect(page.getByRole("region", { name: t[`col_${column}`], exact: true })).toBeVisible();
        await capture(page, `${shot}-${locale}`);
        const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(scroll, `${shot} in ${locale} scrolls sideways`).toBeLessThanOrEqual(client);
      }
      await expectAccessible(page, `${locale}/production/ at 390 x 844 (${t.tab_pending_confirmation})`);
      // the To check tab's "?" open on the phone
      const phoneTip = await openColumnTip(page, locale, "pending_confirmation");
      await capture(page, `production-board-tip-390x844-${locale}`);
      const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(scroll, `the To check tab with its "?" open in ${locale} scrolls sideways`).toBeLessThanOrEqual(client);
      await expectAccessible(page, `${locale}/production/ at 390 x 844 with the "?" of ${t.col_pending_confirmation} open`);
      await page.keyboard.press("Escape");
      await expect(phoneTip).toHaveAttribute("aria-expanded", "false");
      await page.setViewportSize(DESKTOP);
    });
  }
});
