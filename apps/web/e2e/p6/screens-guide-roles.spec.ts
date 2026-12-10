import { expect, test, type Locator, type Page } from "@playwright/test";
import { rebuildDays } from "../support/analytics";
import { uuid, type Api } from "../support/api";
import { freshDevice } from "../support/devices";
import { live, run } from "../support/env";
import { loginOnce } from "../support/fixture";
import { field, fmt, GUIDE_LOCALES, msg, pattern, shoot, type GuideLocale } from "../support/guide";
import { openAs } from "../support/pad";
import { canvasJpeg, runTint } from "../support/photo";
import { currentShift, ensureOpenShift, finishClosingCounts, resolvePendingCounts, settleStation, tallyFor, tallyTotalOf } from "../support/shifts";

// The pictures of the in-app Help's role guides (ADR 0034, decision 4): the cashier, the waiter, the kitchen and bar, the bakers, the
// manager and the admin's day, each walked through its everyday work on the seeded demo bakery, as the demo account of that role, in
// English and in Amharic, at 1180 x 820, with numbered markers over the controls the step's text names. CI makes them here and uploads them
// with the "screens" artifact (test-results/screens/guide/<locale>/<guide>/<section>-<step>.png); the owner reviews them and commits them.
//
// One test per guide, so a guide that fails does not lose the others' pictures. Each guide sets up what its pictures need through the API
// (an order ready to pay, a ticket in each column, a batch in the oven) and its own actions are done on the screens, so the guide is also a
// test of the work it describes. What a guide writes is unique to the run (`run`) or put back at its end (a shift closed is opened again),
// so the spec runs again on the same branch, and the specs after it find the demo bakery as they expect it.

const TABLET = { width: 1180, height: 820 };

interface DemoUser {
  id: number;
  name: string;
  phone: string;
  roles: string[];
}

interface DemoStation {
  id: number;
  code: string;
  name_en: string;
  name_am: string;
}

interface DemoBakery {
  /** the demo admin, on the guides' tablet */
  admin: Api;
  /** a tablet enrolled in the demo branch for these pictures */
  device: string;
  users: DemoUser[];
  stations: DemoStation[];
}

let bakery: Promise<DemoBakery> | null = null;

/** The demo bakery as its admin sees it, and a tablet enrolled there for the guides' pictures. Once per worker. */
function demoBakery(): Promise<DemoBakery> {
  bakery ??= (async () => {
    const phone = process.env.DEMO_ADMIN_PHONE ?? "";
    const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
    if (!phone || !password) throw new Error("DEMO_ADMIN_PHONE and DEMO_ADMIN_PASSWORD must be set (e2e.yml): the e2e job seeds the demo bakery.");
    const { api: signedIn } = await loginOnce(phone, password);
    const device = await freshDevice(signedIn, "guide-roles");
    const admin = signedIn.onDevice(device);
    const users = (await admin.get<{ data: DemoUser[] }>("/users")).data;
    const stations = (await admin.get<{ data: DemoStation[] }>("/stations")).data;
    return { admin, device, users, stations };
  })();
  bakery.catch(() => (bakery = null));
  return bakery;
}

interface DemoPerson {
  /** signed in, on the guides' tablet */
  api: Api;
  id: number;
  name: string;
}

/** The first demo account of `role`, signed in on the guides' tablet (every demo account has the demo password, DemoCredentials). */
async function demoAs(role: string): Promise<DemoPerson> {
  const demo = await demoBakery();
  const user = demo.users.find((u) => u.roles.includes(role));
  if (!user) throw new Error(`the demo bakery has no ${role}`);
  const { api } = await loginOnce(user.phone, process.env.DEMO_ADMIN_PASSWORD ?? "");
  return { api: api.onDevice(demo.device), id: user.id, name: user.name };
}

/** The demo bakery's first station of a kind. */
async function stationOf(code: string): Promise<DemoStation> {
  const station = (await demoBakery()).stations.filter((s) => s.code === code).sort((a, b) => a.id - b.id)[0];
  if (!station) throw new Error(`the demo bakery has no ${code} station`);
  return station;
}

/** The name a screen shows of a bilingual row, in the page's language. */
function named(locale: GuideLocale, row: { name_en: string; name_am: string }): string {
  return locale === "am" ? row.name_am : row.name_en;
}

/** Opens `route` (no locale, e.g. "/till/") in `locale` as `who`, on the guides' tablet. */
async function openOn(page: Page, who: { api: Api }, locale: GuideLocale, route: string): Promise<void> {
  const { device } = await demoBakery();
  await openAs(page, who.api, `${locale}${route}`, { device });
}

/** `text` as a RegExp source that matches it literally. */
function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The page at a tablet's size, with a 30 s budget for each control, so a control that is not there fails fast. */
async function tablet(page: Page): Promise<void> {
  await page.setViewportSize(TABLET);
  page.setDefaultTimeout(30_000);
}

/** The widest a window gets for a table: just under `desk` (1366 px, globals.css), where the admin's layout changes. */
const WIDEST = 1365;

/**
 * Widens the window (up to 1365 px) until no box in the page's main part scrolls sideways, so a table wider than a tablet's page (the
 * audit log, the transfers, the reconciliation's days) shows whole in its picture; the caller puts the tablet's size back after it.
 */
async function wholeTables(page: Page): Promise<void> {
  for (let round = 0; round < 3; round++) {
    const over = await page.evaluate(() => {
      let most = 0;
      for (const element of Array.from(document.querySelectorAll("main *"))) {
        const { overflowX } = getComputedStyle(element);
        if (overflowX === "auto" || overflowX === "scroll") most = Math.max(most, element.scrollWidth - element.clientWidth);
      }
      return most;
    });
    const size = page.viewportSize() ?? TABLET;
    if (over <= 4 || size.width >= WIDEST) return;
    await page.setViewportSize({ width: Math.min(WIDEST, size.width + over + 16), height: size.height });
    // a table measures its box again when the window changes (lib/responsiveTable.ts)
    await page.waitForTimeout(200);
  }
}

// --- the waiter -------------------------------------------------------------------------------------------------------------------------
// The demo waiter on the shared pad, once in each language: the pad unlocked with a fresh 4-digit code, an order at a free table (one
// product tapped, one through its options), sent; a second order, takeaway, sent with more of a product than the station holds, so the API
// refuses it on that line (409 orders.send.shortfall) and it goes once the line is brought down; the first order made ready by the station
// (through the API, as the chef or barista would), the "ready" badge, the order served from My orders; the second order's line given back by
// the station as out of stock ("Returned"); the pad locked. What it leaves: the first order served and unpaid (in the till's queue, as the
// screenshots' orders are), the second cancelled (each of its lines is given back, and an order with every line given back is cancelled).

interface WaiterMenuEntry {
  item_id: number;
  name_en: string;
  name_am: string;
  price: string;
  currency: string;
  available: string;
  station_id: number | null;
}

interface WaiterOrder {
  id: number;
  order_no: string | number;
  status: string;
  table_code?: string | null;
  lines: { id: number; status: string; item: { id: number } }[];
}

interface WaiterTable {
  id: number;
  code: string;
  state: string;
  is_active: boolean;
}


/** The whole units of a decimal string ("12.5000" is 12; the API's figures stay strings, ADR 0004). */
function waiterWhole(qty: string): number {
  return Number(qty.split(".")[0]);
}

/** What the pad can sell now and a station makes (a display-case product is ready at send and never comes back as a ticket). */
async function waiterMenu(api: Api): Promise<WaiterMenuEntry[]> {
  return (await api.get<{ items: WaiterMenuEntry[] }>("/menu")).items.filter((item) => item.station_id !== null && waiterWhole(item.available) >= 1);
}

/** The waiter's newest open order holding every one of `items`. */
async function waiterOrderWith(api: Api, items: number[]): Promise<WaiterOrder> {
  const orders = (await api.get<{ data: WaiterOrder[] }>("/orders", { mine: 1, status: "active" })).data.sort((a, b) => b.id - a.id);
  const order = orders.find((o) => items.every((id) => o.lines.some((line) => line.item.id === id)));
  if (!order) throw new Error(`the waiter has no open order with the items ${items.join(", ")}`);
  return order;
}

/** Who makes a line at its station: the demo chef at the kitchen, the barista at the bar, the admin (who works everywhere) anywhere else. */
async function waiterMaker(stationId: number): Promise<Api> {
  const station = (await demoBakery()).stations.find((s) => s.id === stationId);
  if (station?.code === "kitchen") return (await demoAs("chef")).api;
  if (station?.code === "bar") return (await demoAs("barista")).api;
  return (await demoBakery()).admin;
}

// demoBakery, demoAs, stationOf, openOn, tablet, TABLET

// --- the kitchen and the bar --------------------------------------------------------------------------------------------------------------
// The demo chef on the kitchen display, once in each language (the bar's display is the same screen, its middle column "Making"): the kitchen
// is left with no shift first (its running shift closed and counted as it stands, what waits approved by the admin), so the chef starts it,
// counts it at opening ("Nothing changed") and hands the count in; then two orders the demo waiter sends through the API: the first accepted,
// made ready (its stock is used at that moment), the second given back as out of stock (its only line, so the order is cancelled); the stock
// strip and a transfer request opened and not sent; then the chef closes the shift and counts it, a line typed short to show the reason it
// asks for, put back, and the count handed in as it stands. The kitchen's shift is opened again at the end (what waits approved, a carried
// start), and the first order is served by the waiter, so nothing of it stays on the rail.

interface KitchenMenuEntry {
  item_id: number;
  name_en: string;
  name_am: string;
  available: string;
  station_id: number | null;
}

interface KitchenOrder {
  id: number;
  order_no: string | number;
  lines: { id: number; item: { id: number } }[];
}

interface KitchenCount {
  id: number;
  type: string;
  status: string;
  cash: unknown;
  lines: { item: { id: number; name_en: string; name_am: string }; expected_qty: string | null }[];
}

interface KitchenStripRow {
  item: { id: number; name_en: string; name_am: string };
  unit: string;
}

/** A decimal string without its trailing zeros ("1250.5000" is "1250.5"), as the count screen shows and takes it. */
function kitchenTrim(qty: string): string {
  return qty.includes(".") ? qty.replace(/0+$/, "").replace(/\.$/, "") : qty;
}

/** One unit less (one more when there is less than one), so the line differs from what is expected; exact on 4 dp (ADR 0004). */
function kitchenOff(qty: string): string {
  const [whole, fraction = ""] = qty.split(".");
  const units = BigInt(whole) * BigInt(10_000) + BigInt(fraction.padEnd(4, "0").slice(0, 4));
  const next = units >= BigInt(10_000) ? units - BigInt(10_000) : units + BigInt(10_000);
  const digits = next.toString().padStart(5, "0");
  return kitchenTrim(`${digits.slice(0, -4)}.${digits.slice(-4)}`);
}

/** The window tall enough for `last` to show with the page at its top (a count with many lines), up to 2400 px. */
async function kitchenTallEnough(page: Page, last: Locator): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await last.boundingBox();
  if (!box) return;
  // the kitchen's count runs to some 23 lines: at 1800 px the page scrolled, Nothing changed went under the sticky header and Review off the foot
  await page.setViewportSize({ width: TABLET.width, height: Math.min(2400, Math.max(TABLET.height, Math.ceil(box.y + box.height + 48))) });
}

/** The station's draft count of `type` with lines (not the cash drawer's), the one the count screen opens first. */
async function kitchenDraft(api: Api, shiftId: number, type: "opening" | "closing"): Promise<KitchenCount> {
  const counts = (await api.get<{ data: KitchenCount[] }>(`/shifts/${shiftId}/counts`)).data.sort((a, b) => a.id - b.id);
  const count = counts.find((c) => c.type === type && c.status === "draft" && !c.cash && c.lines.length > 0);
  if (!count) throw new Error(`the kitchen's shift ${shiftId} has no ${type} count with lines`);
  return count;
}

// --- the cashier -----------------------------------------------------------------------------------------------------------------------
// The demo cashier at the demo till, through a whole shift: the till is settled first (its running shift closed and counted through the
// API, a float left in the drawer), so the guide starts the shift on the screen, counts the display case and the drawer, takes four
// payments of the run's own takeaway orders (cash with change, a wallet with its reference and photo split with cash, in each language), refunds
// one of them with the demo manager's PIN, and closes the shift with its cash declaration. Its `finally` leaves the till with an open shift,
// as every spec after this one expects. The orders are new on every run (their lines come from the display case, so they are ready when
// sent and are served at once: each order closes when it is paid).

interface CashierPlace {
  id: number;
  type: string;
  station_id: number | null;
  name_en: string;
  name_am: string;
}

interface CashierMenuItem {
  item_id: number;
  station_id: number | null;
  available: string;
  price: string | null;
}

interface CashierChannel {
  code: string;
  name_en: string;
  name_am: string;
  is_enabled: boolean;
  accepted_now?: boolean;
  requires_photo: boolean;
  requires_reference: boolean;
  reference_pattern: string | null;
  sort: number;
}

interface CashierOrder {
  id: number;
  order_no: string | number;
  currency: string;
  status: string;
  lines: { id: number; status: string; line_total: string }[];
  totals: { total: string; balance: string };
}

interface CashierCount {
  id: number;
  type: string;
  status: string;
  location: { id: number } | null;
  cash: { expected_total: string; counted_total: string; confirmed: boolean; float_left_total: string | null; denominations: Record<string, number | string> } | null;
}

type CashierShift = Awaited<ReturnType<typeof currentShift>>;

/** The most the guide leaves in the drawer for the next shift. */
const CASHIER_FLOAT = 1000;


/** A money string in cents (fixture figures only: the screen's own sums are decimal strings). */
function cashierCents(text: string): number {
  return Math.round(Number(text) * 100);
}

function cashierMoney(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** The float the guide leaves in a drawer that holds `counted`: all of it up to CASHIER_FLOAT. */
function cashierFloat(counted: string): string {
  return cashierMoney(Math.min(cashierCents(counted), CASHIER_FLOAT * 100));
}

/** The float the guide's closing leaves: half of what the drawer holds, in whole birr, up to CASHIER_FLOAT, so the rest goes to the bank. */
function cashierEndFloat(counted: string): string {
  return cashierMoney(Math.min(Math.floor(cashierCents(counted) / 200) * 100, CASHIER_FLOAT * 100));
}

async function cashierCounts(api: Api, shiftId: number): Promise<CashierCount[]> {
  return (await api.get<{ data: CashierCount[] }>(`/shifts/${shiftId}/counts`)).data;
}

async function cashierCount(api: Api, shiftId: number, countId: number): Promise<CashierCount> {
  const count = (await cashierCounts(api, shiftId)).find((c) => c.id === countId);
  if (!count) throw new Error(`count ${countId} is not among the counts of shift ${shiftId}`);
  return count;
}

/** The draft drawer count of the shift's opening or closing. */
async function cashierDrawerCount(api: Api, shiftId: number, type: "opening" | "closing"): Promise<CashierCount & { cash: NonNullable<CashierCount["cash"]> }> {
  const count = (await cashierCounts(api, shiftId)).find((c) => c.type === type && c.status === "draft" && c.cash !== null);
  if (!count?.cash) throw new Error(`shift ${shiftId} has no draft ${type} count of its cash drawer`);
  return { ...count, cash: count.cash };
}

/** Waits until the till's running shift is in one of `statuses` ("none": no shift running), and answers it. */
async function cashierShiftIn(admin: Api, till: { id: number }, statuses: readonly string[]): Promise<CashierShift> {
  const seen: { shift: CashierShift } = { shift: null };
  await expect
    .poll(
      async () => {
        seen.shift = await currentShift(admin, till);
        return seen.shift?.status ?? "none";
      },
      { timeout: 30_000, message: `the till's shift reaches ${statuses.join(" or ")}` },
    )
    .toMatch(new RegExp(`^(${statuses.join("|")})$`));
  return seen.shift;
}

/**
 * Leaves the till with no running shift, the way a cashier ends one: a start in progress is cancelled; an open shift is closed, its drawer
 * declared as expected with up to CASHIER_FLOAT left in it for the next shift (so the guide's opening has a float to count), its other
 * counts handed in as they stand, and what waits for a decision approved by the admin, who counted none of it.
 */
async function cashierSettleTill(admin: Api, cashier: Api, till: { id: number }): Promise<void> {
  await resolvePendingCounts(admin, till);
  const shift = await currentShift(admin, till);
  if (shift?.status === "opening") {
    await admin.post(`/shifts/${shift.id}/cancel`, {});
  } else if (shift) {
    if (shift.status === "open") await admin.post(`/shifts/${shift.id}/close`, {});
    for (const count of await cashierCounts(cashier, shift.id)) {
      if (count.status !== "draft" || !count.cash) continue;
      const denominations = tallyFor(count.cash.expected_total, Object.keys(count.cash.denominations));
      await cashier.put(`/stock-counts/${count.id}/cash`, { denominations, float_left_total: cashierFloat(tallyTotalOf(denominations)) });
      await cashier.post(`/stock-counts/${count.id}/submit`);
    }
    await finishClosingCounts(cashier, shift.id);
  }
  await resolvePendingCounts(admin, till);
  await cashierShiftIn(admin, till, ["none"]);
}

/** The count screen of the shift in `locale`, its places loaded. */
async function cashierOpenCount(page: Page, cashier: { api: Api }, locale: GuideLocale, shiftId: number): Promise<Locator> {
  await openOn(page, cashier, locale, `/shifts/count/?shift=${shiftId}`);
  const places = page.getByRole("navigation", { name: msg(locale, "counts.places"), exact: true });
  await expect(places).toBeVisible();
  return places;
}

/** Chooses a place on the count screen and answers its panel (a region named by the place). */
async function cashierPlace(page: Page, places: Locator, name: string): Promise<Locator> {
  await places.getByRole("button", { name: new RegExp(`^${escapeRe(name)}`) }).click();
  const panel = page.getByRole("region", { name, exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Types the drawer's notes and coins on the screen, one field at a time (each is saved when it is left), waiting for each to reach the
 * server before the next, so two saves never cross; then waits for the declaration to count as made.
 */
async function cashierDeclare(page: Page, locale: GuideLocale, api: Api, shiftId: number, countId: number, tally: Record<string, number>): Promise<void> {
  const table = page.getByRole("region", { name: msg(locale, "counts.cash_denominations"), exact: true });
  const typed = Object.keys(tally).filter((key) => tally[key] > 0);
  // an empty drawer is declared by a zero, so the count is still a declaration
  if (typed.length === 0) typed.push(Object.keys(tally)[0]);
  for (const key of typed) {
    const input = table.getByLabel(fmt(locale, "counts.cash_count_of", { value: key }), { exact: true });
    await input.fill(String(tally[key] ?? 0));
    await input.press("Enter");
    await expect
      .poll(async () => Number((await cashierCount(api, shiftId, countId)).cash?.denominations[key] ?? 0), { timeout: 30_000 })
      .toBe(tally[key] ?? 0);
  }
  await expect.poll(async () => (await cashierCount(api, shiftId, countId)).cash?.confirmed ?? false, { timeout: 30_000 }).toBe(true);
}

/** Hands in the place's count from its panel: "Nothing changed" first for a place of goods, then Review and submit, then Submit count. */
async function cashierHandIn(page: Page, locale: GuideLocale, places: Locator, name: string, cash: boolean): Promise<void> {
  const panel = await cashierPlace(page, places, name);
  if (!cash) {
    const nothing = panel.getByRole("button", { name: msg(locale, "counts.nothing_changed"), exact: true });
    if (await nothing.isEnabled()) {
      await nothing.click();
      await expect(nothing).toBeDisabled();
    }
  }
  await panel.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }).click();
  const review = page.getByRole("dialog", { name: msg(locale, cash ? "counts.cash_review_title" : "counts.review_title"), exact: true });
  await review.getByRole("button", { name: msg(locale, "counts.review_submit"), exact: true }).click();
  await expect(review).toHaveCount(0);
}

/** Makes the window tall enough that `bottom` is in it with the page scrolled to its top (a long waiting list), at least a tablet's height. */
async function cashierFit(page: Page, bottom: Locator): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await bottom.boundingBox();
  const need = box ? Math.ceil(box.y + box.height + 48) : TABLET.height;
  await page.setViewportSize({ width: TABLET.width, height: Math.min(Math.max(TABLET.height, need), 2400) });
}

// --- the bakers' guide ----------------------------------------------------------------------------------------------------------------
// The bread baker works the bakery (a station that needs an overseer, in the demo bakery); the cake baker is the overseer there (and counts
// the cake room). The admin asks for a batch of one of the bakery's products, as the till or the plan would (a baker may not ask:
// production.request is the admin's, the manager's, the cashier's, the chef's and the barista's); the bread baker accepts it, starts it and
// counts it out on the board; the cake baker confirms it; then the bread baker closes the bakery's shift and counts it, and the cake baker
// co-signs the count. What the guide leaves: the batch confirmed (Done today), the count approved by the admin and the bakery's shift open
// again (a carried start), as the other specs expect it.

const BAKERS = "bakers";

interface BakersItem {
  id: number;
  name_en: string;
  name_am: string;
  is_active: boolean;
  fulfilment: string;
  production_station_id: number | null;
  image?: unknown;
}

interface BakersRequest {
  id: number;
  status: string;
  requested_qty: string;
  product: { id: number; name_en: string; name_am: string };
  assigned_to: { id: number; name: string } | null;
  batch: { id: number; status: string; finished_by: { id: number; name: string } | null } | null;
}

interface BakersCard extends BakersRequest {
  recipe: { lines: { short: boolean | null }[] } | null;
  consume_location: { id: number } | null;
  output_location: { id: number } | null;
}

interface BakersCountLine {
  item: { id: number; name_en: string; name_am: string; unit: string };
  expected_qty: string | null;
}

interface BakersCount {
  id: number;
  type: string;
  status: string;
  cash: unknown;
  lines: BakersCountLine[];
}

/** How much the guide's request asks for: a small batch, so the bakery's shelf covers its recipe run after run. */
const BAKERS_QTY = "12";

/** `qty` less `by`, both decimal strings (4 dp at most), written as a person types it ("59", "49750"). */
function bakersLess(qty: string, by: string): string {
  const units = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole) * BigInt(10_000) + BigInt(fraction.padEnd(4, "0").slice(0, 4));
  };
  const left = units(qty) - units(by);
  const digits = left.toString().padStart(5, "0");
  const fraction = digits.slice(-4).replace(/0+$/, "");
  return `${digits.slice(0, -4)}${fraction ? `.${fraction}` : ""}`;
}

function bakersAtLeast(qty: string | null, floor: number): boolean {
  // the whole units are enough for a whole floor (a stock figure is never negative here)
  return qty !== null && BigInt(qty.split(".")[0]) >= BigInt(floor);
}

/**
 * One picture of the bakers' guide. The window is scrolled to the top and, when the marked controls end below 820 px, made taller for this
 * picture only, so every marker is in it without scrolling the page under the station's sticky top bar.
 */
async function bakersShoot(page: Page, locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []): Promise<void> {
  for (const target of targets) await expect(target, `${BAKERS}/${name} (${locale}): a marked control shows`).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  let bottom = 0;
  for (const target of targets) {
    const box = await target.boundingBox();
    if (box) bottom = Math.max(bottom, box.y + box.height);
  }
  const tall = bottom + 48 > TABLET.height;
  if (tall) await page.setViewportSize({ width: TABLET.width, height: Math.ceil((bottom + 48) / 20) * 20 });
  try {
    await shoot(page, locale, BAKERS, name, targets, { show });
  } finally {
    if (tall) await page.setViewportSize(TABLET);
  }
}

/** The production board in `locale` as `who`, loaded. */
async function bakersBoard(page: Page, who: DemoPerson, locale: GuideLocale): Promise<void> {
  await openOn(page, who, locale, "/production/");
  await expect(page.getByRole("heading", { level: 1, name: msg(locale, "production.title"), exact: true })).toBeAttached({ timeout: 30_000 });
  await expect(page.getByText(msg(locale, "production.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
}

/** A column of the board, by its message key ("col_requested"). */
function bakersColumn(page: Page, locale: GuideLocale, column: string): Locator {
  return page.getByRole("region", { name: msg(locale, `production.${column}`), exact: true });
}

/** The card of `product` in a column: the article that holds the product's "Open …" button. */
function bakersCard(page: Page, locale: GuideLocale, column: string, product: string): Locator {
  return bakersColumn(page, locale, column)
    .getByRole("article")
    .filter({ has: page.getByRole("button", { name: fmt(locale, "production.open", { name: product }), exact: true }) });
}

/** A card's one action button ("Accept request: Bread roll"), by the action's key. */
function bakersAction(card: Locator, locale: GuideLocale, action: string, product: string): Locator {
  return card.getByRole("button", { name: fmt(locale, "production.action_of", { action: msg(locale, `production.${action}`), name: product }), exact: true });
}

/** The request card (the drawer beside the board) of `product`, once its recipe has loaded. */
async function bakersPanel(page: Page, locale: GuideLocale, product: string): Promise<Locator> {
  const panel = page.getByRole("region", { name: fmt(locale, "production.card_label", { name: product }), exact: true });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByText(msg(locale, "production.loading_card"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
  return panel;
}

/** The bakery's shift left open: a count waiting is decided, a shift caught opening or counting is settled (counted by the bread baker, so the admin may co-sign and approve it), and a carried start when none runs. */
async function bakersOpenBakery(admin: Api, bakery: DemoStation, baker: DemoPerson): Promise<void> {
  await resolvePendingCounts(admin, bakery);
  const shift = await currentShift(admin, bakery);
  if (shift && shift.status !== "open") {
    await settleStation(admin, bakery, baker.api);
    await resolvePendingCounts(admin, bakery);
  }
  await ensureOpenShift(admin, bakery);
}

/** Leaves the guide's own request settled: cancelled before it started, finished by its baker, confirmed by the overseer. */
async function bakersSettle(admin: Api, requestId: number, baker: DemoPerson, overseer: DemoPerson): Promise<void> {
  try {
    let request = await admin.get<BakersRequest>(`/production/requests/${requestId}`);
    if (request.status === "requested" || request.status === "accepted") {
      await admin.post(`/production/requests/${requestId}/cancel`, { reason: "guide clean-up" });
      return;
    }
    if (request.status === "in_progress" && request.batch?.status === "started") {
      await baker.api.post(`/production/batches/${request.batch.id}/done`, { produced_qty: request.requested_qty, waste_qty: "0" });
      request = await admin.get<BakersRequest>(`/production/requests/${requestId}`);
    }
    if (request.status === "pending_confirmation" && request.batch) {
      const confirmer = request.batch.finished_by?.id === overseer.id ? admin : overseer.api;
      await confirmer.post(`/production/batches/${request.batch.id}/confirm`, {});
    }
  } catch (error) {
    console.warn(`[guide bakers] request ${requestId} was left as it is: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * A request for a small batch of a bakery product nobody has an open request for (a manual request for such a product is refused, 409
 * production.request.already_open), whose recipe the bakery's shelf covers (the card says no line is short), so the overseer's confirm
 * goes through. A product the shelf does not cover is asked for and cancelled again, and the next one is tried.
 */
async function bakersAsk(admin: Api, bakery: DemoStation): Promise<{ request: BakersCard; product: BakersItem }> {
  const board = (await admin.get<{ data: BakersRequest[] }>("/production/requests", { view: "board", limit: 200 })).data;
  const open = new Set(board.filter((r) => ["requested", "accepted", "in_progress", "pending_confirmation"].includes(r.status)).map((r) => r.product.id));
  const products = (await admin.get<{ data: BakersItem[] }>("/items", { kind: "product" })).data
    .filter((p) => p.is_active && p.fulfilment === "to_stock" && p.production_station_id === bakery.id && !open.has(p.id))
    // the ones with a photo first: the card shows it
    .sort((a, b) => Number(!a.image) - Number(!b.image) || a.id - b.id);
  for (const product of products) {
    const asked = await admin.post<{ id: number }>("/production/requests", { client_uuid: uuid(), product_item_id: product.id, qty: BAKERS_QTY });
    const card = await admin.get<BakersCard>(`/production/requests/${asked.id}`);
    if (card.recipe && card.consume_location && card.output_location && card.recipe.lines.every((line) => line.short !== true)) return { request: card, product };
    await admin.post(`/production/requests/${asked.id}/cancel`, { reason: "guide: the shelf is short" });
  }
  throw new Error("no bakery product without an open request whose recipe the bakery's shelf covers");
}

// --- the manager's day --------------------------------------------------------------------------------------------------------------
// The demo manager (stations.all, analytics, shifts.approve, transfers.confirm, purchases.record, production.plan, payments.verify, the
// PIN that approves voids and refunds). What the pictures need is made here: something low on the stock alerts (a reorder minimum raised,
// when nothing is low), an unpaid order per language to void, a transfer the chef asks for, a scheduled request per language, and a closing
// count at the kitchen that differs (the chef closes the kitchen's shift and counts one line one more than expected). Everything is undone or
// used up by the end: the reorder rule put back, the orders voided, the transfer confirmed, the English purchase confirmed and the Amharic
// one cancelled, the scheduled requests cancelled, the count approved and the kitchen's shift open again.

/** A business day in Addis Ababa, `offset` days from today, as YYYY-MM-DD. */
function managerDay(offset: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(new Date(Date.now() + offset * 86_400_000));
}

/**
 * The last 7 days built and nothing waiting, as the analytics screen will read them: GET /analytics/freshness until it answers running
 * false and no stale day, rebuilding the week inline as the admin (analytics.manage; at most 7 days) each time it does not: a write of
 * this run (the payment verified) asks for a rebuild of today, and a day stays "running" until it is built after the ask
 * (RebuildQueue::waiting). Logs, and goes on, after 10 tries.
 */
async function managerWeekBuilt(admin: Api): Promise<void> {
  const from = managerDay(-6);
  const to = managerDay(0);
  for (let attempt = 0; attempt < 10; attempt++) {
    const fresh = await admin.get<{ running: boolean; stale_days: string[] }>("/analytics/freshness", { from, to });
    if (!fresh.running && fresh.stale_days.length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    await rebuildDays(admin, from, to).catch((error: unknown) => console.warn(`[guide manager] the week's analytics were not rebuilt: ${String(error)}`));
  }
  console.warn("[guide manager] the week's analytics still read as running or not built after 10 rebuilds");
}

/** A unit as the screen words it (lib/useUnitText.ts): the counting units are words, the measures symbols. */
function unitWord(locale: GuideLocale, code: string): string {
  return ["pcs", "slice", "tray"].includes(code) ? msg(locale, `units.${code}`) : code;
}

/** A decimal quantity one whole unit more (strings, never floats: ADR 0004). */
function managerPlusOne(qty: string): string {
  const [whole, fraction] = qty.split(".");
  const next = (BigInt(whole || "0") + BigInt(1)).toString();
  return fraction ? `${next}.${fraction}` : next;
}

interface ManagerOrder {
  id: number;
  order_no: string | number;
}

interface ManagerReorderRule {
  id: number;
  item: { id: number };
  location: { id: number } | null;
  min_qty: string;
  notify_roles: string[];
  is_active: boolean;
}

/** A reorder minimum no stocked figure of the demo bakery reaches (NUMERIC(10,4): six whole digits). */
const MANAGER_LOW_MIN = "999999";

/**
 * Something low on Today's Stock alerts, for its picture, when nothing is: an ingredient stocked at one of the bakery's places is given a
 * reorder minimum above what is there, by a rule made for it (or its own rule, raised, when it has one). No stock moves (the ledger is
 * untouched). The rule tells only "station" (the people assigned to the place's station, in the bell only: no push, no Telegram,
 * NotifyStockLow), and every place of the demo bakery has a station (the store's is "store", DemoBakery), so the place whose station has the
 * fewest people is taken. Answers how to put it back (the rule made is deleted, the one raised gets its minimum and its people back), or
 * null when something is low already.
 */
async function managerLowStock(admin: Api): Promise<(() => Promise<void>) | null> {
  if ((await admin.get<{ data: unknown[] }>("/reorder-list")).data.length > 0) return null;
  const people = (await admin.get<{ data: { stations?: { station_id: number }[] }[] }>("/users")).data;
  const heard = (station: number | null) => (station === null ? 0 : people.filter((u) => (u.stations ?? []).some((s) => s.station_id === station)).length);
  const places = (await admin.get<{ data: { id: number; type: string; station_id: number | null }[] }>("/locations")).data
    .filter((p) => p.type !== "cash_drawer")
    .sort((a, b) => heard(a.station_id) - heard(b.station_id));
  const ingredients = new Set((await admin.get<{ data: { id: number; is_active: boolean }[] }>("/items", { kind: "ingredient" })).data.filter((i) => i.is_active).map((i) => i.id));
  const rules = (await admin.get<{ data: ManagerReorderRule[] }>("/reorder-rules")).data;
  const candidates: { place: number; item: number; rule: ManagerReorderRule | undefined }[] = [];
  for (const place of places) {
    const stock = (await admin.get<{ data: { item_id: number; available: string }[] }>("/stock", { location: place.id })).data;
    for (const line of stock) {
      // under the minimum by a long way, whatever the unit (the whole units, as a string's digits: ADR 0004)
      if (!ingredients.has(line.item_id) || BigInt(line.available.split(".")[0] || "0") >= BigInt(900_000)) continue;
      candidates.push({ place: place.id, item: line.item_id, rule: rules.find((r) => r.item.id === line.item_id && r.location?.id === place.id) });
    }
  }
  // the quietest place first (candidates keep the places' order); at it a rule of its own first, as deleting it afterwards leaves every
  // existing rule as it was
  const quietest = candidates[0]?.place;
  const fresh = candidates.find((c) => c.place === quietest && c.rule === undefined) ?? candidates.find((c) => c.rule === undefined);
  if (fresh) {
    const made = await admin.post<{ id: number }>("/reorder-rules", { item_id: fresh.item, location_id: fresh.place, min_qty: MANAGER_LOW_MIN, reorder_qty: "1", notify_roles: ["station"] });
    return async () => {
      await admin.delete(`/reorder-rules/${made.id}`);
    };
  }
  const raised = candidates.find((c) => c.rule?.is_active)?.rule;
  if (!raised) {
    console.warn("[guide manager] no active ingredient is stocked at any place: Today's Stock alerts stay empty in today-floor");
    return null;
  }
  await admin.patch(`/reorder-rules/${raised.id}`, { min_qty: MANAGER_LOW_MIN, notify_roles: ["station"] });
  return async () => {
    await admin.patch(`/reorder-rules/${raised.id}`, { min_qty: raised.min_qty, notify_roles: raised.notify_roles });
  };
}

/** The demo waiter sends a takeaway order of one product made at a station, for the manager to void. */
async function managerOrderToVoid(waiter: DemoPerson): Promise<ManagerOrder> {
  const menu = (await waiter.api.get<{ items: { item_id: number; station_id: number | null; available: string }[] }>("/menu")).items;
  const item = menu.find((entry) => entry.station_id !== null && Number(entry.available) >= 1);
  if (!item) throw new Error("the demo bakery's menu has no product made at a station with stock to sell");
  return waiter.api.post<ManagerOrder>("/orders", { client_uuid: uuid(), type: "takeaway", send: true, lines: [{ client_uuid: uuid(), item_id: item.item_id, qty: "1" }] });
}

interface ManagerCountRow {
  id: number;
  status: string;
  cash: unknown;
  lines: { item: { id: number }; expected_qty: string | null }[];
}

/**
 * A closing count of the kitchen waiting for a manager: the chef closes the kitchen's open shift, counts its first line one more than
 * expected with a variance reason, hands it in (pending_approval: the kitchen's counting rules ask a manager to decide a difference) and hands
 * in the rest as they stand. Returns the count and the shift. With the co-sign rule on at the kitchen the admin co-signs first.
 */
async function managerPendingCount(chef: DemoPerson, admin: Api, kitchen: DemoStation): Promise<{ countId: number; shiftId: number }> {
  await resolvePendingCounts(admin, kitchen);
  await ensureOpenShift(admin, kitchen);
  const shift = await currentShift(admin, kitchen);
  if (!shift) throw new Error("the kitchen has no open shift to close");
  await chef.api.post(`/shifts/${shift.id}/close`, {});
  const counts = (await chef.api.get<{ data: ManagerCountRow[] }>(`/shifts/${shift.id}/counts`)).data;
  const count = counts.find((c) => c.status === "draft" && !c.cash && c.lines.length > 0);
  if (!count) throw new Error("the kitchen's closing has no stock count with lines");
  const line = count.lines[0];
  const reasons = (await chef.api.get<{ data: { id: number; requires_note: boolean; is_active: boolean }[] }>("/variance-reasons")).data.filter((r) => r.is_active);
  const reason = reasons.find((r) => !r.requires_note) ?? reasons[0];
  if (!reason) throw new Error("the demo bakery has no active variance reason");
  await chef.api.put(`/stock-counts/${count.id}/lines`, { confirm_all: true });
  await chef.api.put(`/stock-counts/${count.id}/lines`, {
    lines: [{ item_id: line.item.id, counted_qty: managerPlusOne(line.expected_qty ?? "0"), confirm: true, reason_id: reason.id, ...(reason.requires_note ? { reason_note: "Found on the back shelf" } : {}) }],
  });
  let handed = await chef.api.post<{ status: string }>(`/stock-counts/${count.id}/submit`);
  if (handed.status === "awaiting_cosign") handed = await admin.post<{ status: string }>(`/stock-counts/${count.id}/cosign`, {});
  if (handed.status !== "pending_approval") throw new Error(`the kitchen's count went to "${handed.status}", not to a manager's decision (Admin > System > Counting rules)`);
  // the kitchen's other places, as they stand (nothing differs, so nothing waits)
  await finishClosingCounts(chef.api, shift.id);
  return { countId: count.id, shiftId: shift.id };
}

// --- the admin's day -----------------------------------------------------------------------------------------------------------------
// The demo admin, on the guides' tablet: Today's shifts and system cards, the counts waiting for a decision, a person's Manage drawer, a
// spare tablet revoked on Devices (one enrolled for each language, unique to the run), the System page's health and the audit log filtered
// to the admin's own writes (the revoke just made is the newest). Nothing else is written.

/** A spare tablet of this run enrolled in the demo branch, for the Devices pictures: its id, the short code the list shows and its name. */
async function adminSpareDevice(admin: Api, name: string): Promise<{ fingerprint: string; code: string; name: string }> {
  const fingerprint = `guide-${run}-spare-${uuid().slice(0, 8)}`;
  await admin.onDevice(fingerprint).post("/devices", { name, fingerprint, kind: "tablet", client_uuid: uuid() });
  // shortDeviceId (src/lib/device.ts): the last 8 characters, in capitals
  return { fingerprint, code: fingerprint.slice(-8).toUpperCase(), name };
}

test.describe("guide pictures: the role guides", () => {
  test.describe.configure({ retries: 0 });
  test.skip(live, "CI only: the guides' pictures are taken on the seeded demo bakery");
  // a tablet in the bakery is on the bakery's time: on the runner's UTC a due time typed as 06:00 showed as 3:00 in the morning, and a
  // purchase's date as the day before
  test.use({ timezoneId: "Africa/Addis_Ababa" });

  test("waiter: the pad unlocked, an order taken and sent, a shortfall, ready items served, the pad locked", async ({ page }) => {
    test.setTimeout(600_000);
    await tablet(page);
    const GUIDE = "waiter";
    const shot = (locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []) => shoot(page, locale, GUIDE, name, targets, { show });
    const demo = await demoBakery();
    const waiter = await demoAs("waiter");
    // a fresh code for the demo waiter, as the admin gives one in Admin > People (only its hash is kept, so it cannot be read back)
    const { short_code: code } = await demo.admin.post<{ short_code: string }>(`/users/${waiter.id}/short-code/reset`);

    // two products a station makes, with enough for one and two of them; the stations' shifts open, so a send can reserve their stock
    const menu = await waiterMenu(waiter.api);
    const plenty = menu.filter((item) => waiterWhole(item.available) >= 3);
    const first = plenty[0];
    const second = plenty.find((item) => item.item_id !== first?.item_id) ?? first;
    if (!first || !second) throw new Error("the demo menu has no product a station makes with three or more available");
    for (const stationId of new Set(menu.map((item) => item.station_id as number))) await ensureOpenShift(demo.admin, { id: stationId });

    const ordersButton = (locale: GuideLocale) => page.getByRole("button", { name: new RegExp(`^${escapeRe(msg(locale, "pad.orders_button").split("{count}")[0])}`) });

    for (const locale of GUIDE_LOCALES) {
      const cart = page.getByRole("region", { name: msg(locale, "pad.cart"), exact: true });
      const send = cart.getByRole("button", { name: msg(locale, "pad.send"), exact: true });
      const card = (item: WaiterMenuEntry) =>
        page.getByRole("tabpanel").getByRole("button", { name: pattern(locale, "pad.add_item", { name: named(locale, item), price: item.price, currency: item.currency }) });
      const sent = page.getByRole("status").filter({ hasText: msg(locale, "pad.sent") });
      // the toast stays 8 s (PadScreen NOTICE_MS), then its status line is emptied: a picture after a send waits for it to go
      const sentGone = () => expect(sent).toHaveCount(0, { timeout: 15_000 });

      // --- unlock: the waiter picks their name (ADR 0035, per-waiter locks), then types their 4-digit code ---------------------------
      await openOn(page, waiter, locale, "/pad/");
      const lock = page.getByRole("heading", { name: msg(locale, "pad.who_title"), exact: true });
      await expect(lock).toBeVisible({ timeout: 30_000 });
      // in the page's main part: the header's account button carries a name too
      const mine = page.getByRole("main").getByRole("button", { name: new RegExp(`^${escapeRe(waiter.name)}(?:$|[,፣])`) });
      await shot(locale, "unlock-name", [lock, mine]);
      await mine.click();
      await expect(page.getByRole("heading", { name: fmt(locale, "pad.enter_code_for", { name: waiter.name }), exact: true })).toBeVisible({ timeout: 30_000 });
      for (const digit of code) await page.getByRole("button", { name: digit, exact: true }).click();
      const unlock = page.getByRole("button", { name: msg(locale, "pad.unlock"), exact: true });
      await shot(locale, "unlock-code", [page.getByRole("status", { name: msg(locale, "pad.code_label"), exact: true }), page.getByRole("button", { name: msg(locale, "pad.clear_aria"), exact: true }), unlock]);
      await unlock.click();
      await expect(lock).toBeHidden({ timeout: 30_000 });

      // --- an order: the table, the products, their options, the cart, Send ---------------------------------------------------------------
      const tables = (await waiter.api.get<{ data: WaiterTable[] }>("/dining-tables")).data.filter((t) => t.is_active);
      const table = tables.find((t) => t.state === "free") ?? tables[0];
      if (!table) throw new Error("the demo bakery has no table");
      await page.getByRole("button", { name: msg(locale, "pad.change_table_aria"), exact: true }).click();
      const sheet = page.getByRole("dialog", { name: msg(locale, "pad.tables"), exact: true });
      const tableButton = sheet.getByRole("button", { name: fmt(locale, "pad.table_button", { code: table.code, state: msg(locale, `pad.state_${table.state}`) }), exact: true });
      await shot(locale, "order-table", [sheet.getByRole("group", { name: msg(locale, "pad.type_label"), exact: true }), tableButton]);
      await tableButton.click();
      await expect(sheet).toHaveCount(0);

      const tabs = page.getByRole("tablist", { name: msg(locale, "pad.menu_tabs"), exact: true });
      await tabs.getByRole("tab", { name: msg(locale, "pad.tab_all"), exact: true }).click();
      await card(first).click();
      await expect(cart.getByRole("textbox", { name: fmt(locale, "pad.qty_label", { name: named(locale, first) }), exact: true })).toHaveValue("1");
      const more = page.getByRole("button", { name: fmt(locale, "pad.more_options", { name: named(locale, second) }), exact: true });
      await shot(locale, "order-add", [tabs, card(first), more]);

      await more.click();
      const options = page.getByRole("dialog", { name: fmt(locale, "pad.options_title", { name: named(locale, second) }), exact: true });
      const qty = options.getByLabel(field(locale, "pad.options_qty"));
      await qty.fill("2");
      const note = options.getByLabel(field(locale, "pad.options_note"));
      await note.fill(locale === "am" ? "ያለ ስኳር" : "No sugar");
      const addToOrder = options.getByRole("button", { name: msg(locale, "pad.options_add"), exact: true });
      await shot(locale, "order-options", [qty, note, addToOrder]);
      await addToOrder.click();
      await expect(options).toHaveCount(0);

      await shot(locale, "order-cart", [
        cart.getByRole("button", { name: fmt(locale, "pad.increase", { name: named(locale, first) }), exact: true }),
        cart.getByRole("button", { name: msg(locale, "pad.order_note_add"), exact: true }),
        send,
      ]);
      await send.click();
      await expect(sent).toBeVisible({ timeout: 30_000 });
      // the toast shows for 8 s (PadScreen NOTICE_MS): the picture is taken while it is there
      await shot(locale, "order-sent", [sent, ordersButton(locale)]);

      // --- not enough stock: more of a product than its station holds, refused on that line ------------------------------------------------
      // read again now: the first order reserved its share
      const now = await waiterMenu(waiter.api);
      const short = now.filter((item) => waiterWhole(item.available) + 1 <= 999).sort((a, b) => waiterWhole(a.available) - waiterWhole(b.available))[0];
      if (!short) throw new Error("no product on the demo menu has fewer than 999 available");
      const beside = now.find((item) => item.item_id !== short.item_id && waiterWhole(item.available) >= 1);
      if (!beside) throw new Error("the demo menu has a single product a station makes");
      await page.getByRole("button", { name: msg(locale, "pad.change_table_aria"), exact: true }).click();
      await sheet.getByRole("button", { name: msg(locale, "pad.type_takeaway"), exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await card(beside).click();
      await card(short).click();
      const shortQty = cart.getByRole("textbox", { name: fmt(locale, "pad.qty_label", { name: named(locale, short) }), exact: true });
      await shortQty.fill(String(waiterWhole(short.available) + 1));
      await shortQty.blur();
      await send.click();
      // the inner locator of `has` is searched inside each list item, so it is rooted at the page, not at the cart
      const shortLine = cart.getByRole("listitem").filter({ has: page.getByRole("textbox", { name: fmt(locale, "pad.qty_label", { name: named(locale, short) }), exact: true }) });
      const refusal = shortLine.getByRole("alert");
      await expect(refusal).toBeVisible({ timeout: 30_000 });
      // the refused send also waits in the conflict tray under the top bar (outbox, step 5.2c): the cart is kept whole beside it, from its
      // first line to its Cancel this order
      await shot(locale, "stock-short", [refusal, shortQty, cart.getByRole("button", { name: fmt(locale, "pad.decrease", { name: named(locale, short) }), exact: true }), send], [
        cart.getByRole("listitem").first(),
        // Cancel this order once the order is on the server, Clear the cart before (Cart.tsx)
        cart.getByRole("button", { name: new RegExp(`^(${escapeRe(msg(locale, "pad.cancel_unsent"))}|${escapeRe(msg(locale, "pad.clear_cart"))})$`) }),
      ]);
      // brought down to one, the same order goes
      await shortQty.fill("1");
      await shortQty.blur();
      await expect(refusal).toHaveCount(0);
      await send.click();
      await expect(sent).toBeVisible({ timeout: 30_000 });

      // --- ready: the station makes the first order (as the chef or barista would on their display) ---------------------------------------
      const firstOrder = await waiterOrderWith(waiter.api, [first.item_id, second.item_id]);
      for (const line of firstOrder.lines) {
        const item = menu.find((m) => m.item_id === line.item.id);
        const maker = await waiterMaker(item?.station_id ?? 0);
        await maker.post(`/order-lines/${line.id}/accept`);
        await maker.post(`/order-lines/${line.id}/ready`);
      }
      const orders = ordersButton(locale);
      // the badge counts every ready line of the waiter's open orders (an earlier order of the demo waiter's may hold one too)
      await expect(orders).toContainText(new RegExp(msg(locale, "pad.ready_badge").split("{count}").map(escapeRe).join(String.raw`\d+`)), { timeout: 30_000 });
      await sentGone();
      await shot(locale, "ready-badge", [orders, page.getByRole("button", { name: new RegExp(`^(${escapeRe(msg(locale, "pad.mute"))}|${escapeRe(msg(locale, "pad.unmute"))})$`) })]);

      await orders.click();
      const drawer = page.getByRole("dialog", { name: msg(locale, "pad.orders_title"), exact: true });
      // the number alone may repeat (an open order of an earlier day keeps its number), so its table is matched too
      const orderCard = (order: WaiterOrder) => {
        const heading = escapeRe(fmt(locale, "pad.order_heading", { no: String(order.order_no) }));
        const table = order.table_code ? ` · .*(?<![\\p{L}\\p{N}])${escapeRe(order.table_code)}(?![\\p{L}\\p{N}]).*` : "(?: · .*)?";
        return drawer.getByRole("article").filter({ has: page.getByRole("heading", { name: new RegExp(`^${heading}${table}$`, "u") }) });
      };
      const firstCard = orderCard(firstOrder);
      const serveFirst = firstCard.getByRole("button", { name: fmt(locale, "pad.serve_line", { name: named(locale, first) }), exact: true }).first();
      await sentGone();
      await shot(locale, "ready-serve", [firstCard, serveFirst]);
      // handed over: every line of the order served (a button waits while its write is queued, then goes)
      const serve = firstCard.getByRole("button", { name: pattern(locale, "pad.serve_line") });
      // one at a time: a clicked button stays until its write is saved, so the next click waits for it to go
      for (let left = await serve.count(); left > 0; left--) {
        await serve.first().click();
        await expect(serve).toHaveCount(left - 1, { timeout: 30_000 });
      }

      // --- given back: the station has none of the product after all and returns the line as out of stock --------------------------------
      const secondOrder = await waiterOrderWith(waiter.api, [short.item_id, beside.item_id]);
      const shortLineId = secondOrder.lines.find((line) => line.item.id === short.item_id)?.id;
      const besideLineId = secondOrder.lines.find((line) => line.item.id === beside.item_id)?.id;
      await (await waiterMaker(short.station_id ?? 0)).post(`/order-lines/${shortLineId}/reject`, { reason: "out_of_stock" });
      const returned = orderCard(secondOrder).getByText(pattern(locale, "pad.line_rejected"));
      await sentGone();
      await shot(locale, "stock-returned", [returned]);
      // the other line given back too, so the order is cancelled and nothing of it stays on a station's rail
      await (await waiterMaker(beside.station_id ?? 0)).post(`/order-lines/${besideLineId}/reject`, { reason: "out_of_stock" });

      // --- lock: nothing of the waiter stays on the pad ------------------------------------------------------------------------------------
      await drawer.getByRole("button", { name: msg(locale, "pad.close"), exact: true }).click();
      await expect(drawer).toHaveCount(0);
      const lockPad = page.getByRole("button", { name: msg(locale, "pad.lock"), exact: true });
      await sentGone();
      await shot(locale, "lock-pad", [lockPad]);
      await lockPad.click();
      await expect(lock).toBeVisible({ timeout: 30_000 });
    }
  });

  test("kitchen-bar: the shift started and counted, tickets New, Cooking and Ready, a line given back, the stock strip, the shift closed and counted", async ({ page }) => {
    test.setTimeout(600_000);
    await tablet(page);
    const GUIDE = "kitchen-bar";
    const shot = (locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []) => shoot(page, locale, GUIDE, name, targets, { show });
    const demo = await demoBakery();
    const chef = await demoAs("chef");
    const waiter = await demoAs("waiter");
    const kitchen = await stationOf("kitchen");
    const region = (locale: GuideLocale) => page.getByRole("region", { name: msg(locale, "shifts.region"), exact: true });
    const toggle = (locale: GuideLocale) => region(locale).locator("button[data-shift-toggle]");
    const strip = page.getByTestId("shift-strip");
    const display = async (locale: GuideLocale) => {
      await openOn(page, chef, locale, "/kds/kitchen/");
      await expect(page.getByRole("heading", { level: 1, name: msg(locale, "kds.kitchen_title"), exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(msg(locale, "kds.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
    };
    const countPage = async (locale: GuideLocale, shiftId: number) => {
      await page.setViewportSize(TABLET);
      await openOn(page, chef, locale, `/shifts/count/?shift=${shiftId}`);
      await expect(page.getByRole("heading", { level: 1, name: msg(locale, "counts.title"), exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true })).toBeEnabled({ timeout: 30_000 });
    };
    let served: { id: number }[] = [];

    try {
      // --- start: a kitchen with no shift running --------------------------------------------------------------------------------------
      await resolvePendingCounts(demo.admin, kitchen);
      await settleStation(demo.admin, kitchen, chef.api);
      await resolvePendingCounts(demo.admin, kitchen);
      expect(await currentShift(demo.admin, kitchen), "the kitchen still has a running shift").toBeNull();

      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const start = strip.getByRole("button", { name: msg(locale, "shifts.start"), exact: true });
        await shot(locale, "start-shift", [toggle(locale), start]);
        if (locale === "am") await start.click();
      }
      // the opening count is on at the kitchen by default (Admin > System > Counting rules): the shift is `opening` until it is handed in
      await expect
        .poll(async () => (await currentShift(demo.admin, kitchen))?.status, {
          message: "the kitchen's shift is not opening: its opening count must be on (Admin > System > Counting rules) for the start-count pictures",
          timeout: 30_000,
        })
        .toBe("opening");
      const opening = await currentShift(demo.admin, kitchen);
      if (!opening) throw new Error("the kitchen's shift did not start");
      const openingCount = await kitchenDraft(chef.api, opening.id, "opening");
      const openingLine = openingCount.lines[0];

      for (const locale of GUIDE_LOCALES) {
        await countPage(locale, opening.id);
        const review = page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true });
        await kitchenTallEnough(page, review);
        // the handover sits above some 23 count lines: with it, Nothing changed and Review do not fit one window even at 2400 px, so the
        // picture keeps the three marked controls and the text says where the handover is
        await shot(locale, "start-count", [
          page.getByRole("button", { name: msg(locale, "counts.nothing_changed"), exact: true }),
          page.getByRole("textbox", { name: fmt(locale, "counts.counted_for", { item: named(locale, openingLine.item) }), exact: true }),
          review,
        ]);
      }
      // "Nothing changed": every line at the figure carried from the last closing (nothing moved at the kitchen since it was counted)
      await page.getByRole("button", { name: msg("am", "counts.nothing_changed"), exact: true }).click();
      await expect(page.getByText(msg("am", "counts.mark_not_counted"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
      for (const locale of ["am", "en"] as const) {
        // the review dialog on a tablet's screen (the Amharic count page is still in the tall window of its picture)
        if (locale === "am") await page.setViewportSize(TABLET);
        if (locale === "en") await countPage(locale, opening.id);
        await page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }).click();
        const dialog = page.getByRole("dialog", { name: msg(locale, "counts.review_title"), exact: true });
        const submit = dialog.getByRole("button", { name: msg(locale, "counts.review_submit"), exact: true });
        await shot(locale, "start-review", [dialog.getByText(pattern(locale, "counts.review_summary")), submit]);
        if (locale === "am") await dialog.getByRole("button", { name: msg(locale, "counts.review_back"), exact: true }).click();
        else await submit.click();
        await expect(dialog).toHaveCount(0, { timeout: 30_000 });
      }
      // every opening count in: the shift opens
      await expect.poll(async () => (await currentShift(demo.admin, kitchen))?.status, { timeout: 30_000 }).toBe("open");
      await page.setViewportSize(TABLET);

      // --- orders: two the demo waiter sends to the kitchen ------------------------------------------------------------------------------
      const menu = (await waiter.api.get<{ items: KitchenMenuEntry[] }>("/menu")).items.filter((item) => item.station_id === kitchen.id && !/^0(\.0+)?$/.test(item.available));
      const made = menu[0];
      const back = menu[1] ?? menu[0];
      if (!made || !back) throw new Error("the demo kitchen has nothing on the menu that can be sold now");
      const tables = (await waiter.api.get<{ data: { id: number; is_active: boolean }[] }>("/dining-tables")).data.filter((t) => t.is_active);
      const order = (item: KitchenMenuEntry, table: number) =>
        waiter.api.post<KitchenOrder>("/orders", {
          client_uuid: uuid(),
          ...(tables[table] ? { type: "dine_in", dining_table_id: tables[table].id } : { type: "takeaway" }),
          send: true,
          lines: [{ client_uuid: uuid(), item_id: item.item_id, qty: "1" }],
        });
      const first = await order(made, 1);
      served = first.lines;
      const second = await order(back, 2);
      const ticket = (locale: GuideLocale, column: string, sent: KitchenOrder) =>
        page
          .getByRole("region", { name: msg(locale, `kds.${column}`), exact: true })
          .getByRole("article", { name: fmt(locale, "kds.order_no", { no: String(sent.order_no) }), exact: true });
      // the texts follow a ticket from column to column ("moves to Cooking"): the three columns' headings stay in these pictures, and the
      // window grows when the ticket is too far down its column to show above the stock strip with them
      const headings = (locale: GuideLocale) =>
        ["column_new", "column_cooking", "column_ready"].map((column) => page.getByRole("heading", { level: 2, name: msg(locale, `kds.${column}`), exact: true }));

      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const card = ticket(locale, "column_new", first);
        const accept = card.getByRole("button", { name: fmt(locale, "kds.accept_line", { name: named(locale, made) }), exact: true });
        await shot(
          locale,
          "orders-new",
          [card, accept, card.getByRole("button", { name: fmt(locale, "kds.reject_line", { name: named(locale, made) }), exact: true })],
          headings(locale),
        );
        if (locale === "am") await accept.click();
      }
      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const card = ticket(locale, "column_cooking", first);
        const ready = card.getByRole("button", { name: fmt(locale, "kds.ready_line", { name: named(locale, made) }), exact: true });
        await shot(locale, "orders-cooking", [card, ready], headings(locale));
        if (locale === "am") await ready.click();
      }
      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const card = ticket(locale, "column_ready", first);
        await shot(locale, "orders-ready", [card, card.locator("p").filter({ hasText: msg(locale, "kds.status_ready") })], headings(locale));
      }
      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const card = ticket(locale, "column_new", second);
        await card.getByRole("button", { name: fmt(locale, "kds.reject_line", { name: named(locale, back) }), exact: true }).click();
        const reason = card.getByRole("radio", { name: msg(locale, "kds.reason_out_of_stock"), exact: true });
        await reason.check();
        const confirm = card.getByRole("button", { name: msg(locale, "kds.reject_confirm"), exact: true });
        await shot(locale, "orders-reject", [reason, confirm]);
        if (locale === "am") await confirm.click();
        else await card.getByRole("button", { name: msg(locale, "kds.reject_cancel"), exact: true }).click();
      }
      // its only line given back: the order is cancelled and leaves the rail
      await expect(ticket("am", "column_new", second)).toHaveCount(0, { timeout: 30_000 });

      // --- stock: the strip, and a transfer asked of the store (opened, not sent) -----------------------------------------------------------
      const stock = await chef.api.get<{ location_id: number | null; data: KitchenStripRow[] }>(`/stations/${kitchen.id}/stock-strip`, { limit: 8 });
      const row = stock.data[0];
      if (stock.location_id === null || !row) throw new Error("the demo kitchen has no stock place, or nothing stocked there");
      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        const stripRegion = page.getByRole("region", { name: msg(locale, "stations.strip_title"), exact: true });
        const ask = stripRegion.getByRole("button", { name: fmt(locale, "stations.request_transfer_of", { name: named(locale, row.item) }), exact: true });
        await shot(locale, "stock-strip", [stripRegion, ask, stripRegion.getByRole("button", { name: msg(locale, "stations.request_stock"), exact: true })]);
        await ask.click();
        const sheet = page.getByRole("dialog", { name: fmt(locale, "transfer.title", { name: named(locale, row.item) }), exact: true });
        const qty = sheet.getByLabel(field(locale, "transfer.qty", { unit: unitWord(locale, row.unit) }));
        await qty.fill(["g", "ml"].includes(row.unit) ? "2000" : "2");
        await shot(locale, "stock-request", [qty, sheet.getByRole("button", { name: msg(locale, "transfer.send"), exact: true })]);
        await sheet.getByRole("button", { name: msg(locale, "transfer.close"), exact: true }).click();
        await expect(sheet).toHaveCount(0);
      }

      // --- close: the shift closed from its menu, and the closing count --------------------------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await display(locale);
        await toggle(locale).click();
        const panel = region(locale).locator("[data-shift-panel]");
        await panel.getByRole("button", { name: msg(locale, "shifts.close"), exact: true }).click();
        const dialog = page.getByRole("dialog", { name: msg(locale, "shifts.close_title"), exact: true });
        const close = dialog.getByRole("button", { name: msg(locale, "shifts.close"), exact: true });
        await shot(locale, "close-confirm", [close, dialog.getByRole("button", { name: msg(locale, "shifts.close_keep"), exact: true })]);
        if (locale === "am") await close.click();
        else await dialog.getByRole("button", { name: msg(locale, "shifts.close_keep"), exact: true }).click();
        await expect(dialog).toHaveCount(0);
      }
      await expect.poll(async () => (await currentShift(demo.admin, kitchen))?.status, { timeout: 30_000 }).toBe("counting");
      const closing = await currentShift(demo.admin, kitchen);
      if (!closing) throw new Error("the kitchen's shift did not close");
      const closingCount = await kitchenDraft(chef.api, closing.id, "closing");
      const line = closingCount.lines.find((l) => l.expected_qty !== null) ?? closingCount.lines[0];
      const expected = kitchenTrim(line.expected_qty ?? "0");

      for (const locale of GUIDE_LOCALES) {
        await countPage(locale, closing.id);
        const item = named(locale, line.item);
        const counted = page.getByRole("textbox", { name: fmt(locale, "counts.counted_for", { item }), exact: true });
        // a figure that differs: the line asks for a reason
        await counted.fill(kitchenOff(line.expected_qty ?? "0"));
        await counted.blur();
        const reason = page.getByRole("combobox", { name: fmt(locale, "counts.reason_for", { item }), exact: true });
        await expect(reason).toBeVisible({ timeout: 30_000 });
        const review = page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true });
        await kitchenTallEnough(page, review);
        await shot(locale, "close-count", [page.getByRole("button", { name: msg(locale, "counts.nothing_changed"), exact: true }), counted, reason, review]);
        // put back as expected: nothing to explain, so the count changes no stock
        await counted.fill(expected);
        await counted.blur();
        await expect(reason).toHaveCount(0, { timeout: 30_000 });
      }
      // handed in as it stands: Nothing changed, Review and submit, Submit count
      await page.getByRole("button", { name: msg("am", "counts.nothing_changed"), exact: true }).click();
      await expect(page.getByText(msg("am", "counts.mark_not_counted"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
      await page.getByRole("button", { name: msg("am", "counts.review_button"), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: msg("am", "counts.review_title"), exact: true });
      await dialog.getByRole("button", { name: msg("am", "counts.review_submit"), exact: true }).click();
      await expect(dialog).toHaveCount(0, { timeout: 30_000 });
      // every closing count in: the shift waits for its approval and the kitchen is free
      await expect.poll(async () => (await currentShift(demo.admin, kitchen))?.status ?? null, { timeout: 30_000 }).toBeNull();
    } finally {
      await page.setViewportSize(TABLET);
      // the kitchen as the specs after this one expect it: its shift open, and the first order handed over, so its ticket leaves the rail
      try {
        await resolvePendingCounts(demo.admin, kitchen);
        await ensureOpenShift(demo.admin, kitchen);
      } catch (error) {
        console.warn(`[guide kitchen-bar] the kitchen's shift was not put back: ${error instanceof Error ? error.message : String(error)}`);
      }
      for (const line of served) await waiter.api.tryPost(`/order-lines/${line.id}/served`);
    }
  });

  test("cashier: a till shift from its start to its close, payments in cash, by wallet and split, a refund with a manager's PIN", async ({ page }) => {
    test.setTimeout(900_000);
    await tablet(page);
    const GUIDE = "cashier";
    const demo = await demoBakery();
    const { admin } = demo;
    const cashier = await demoAs("cashier");
    const till = await stationOf("till");
    const places = (await admin.get<{ data: CashierPlace[] }>("/locations")).data;
    const displayCase = places.find((p) => p.type === "display_case" && p.station_id === till.id);
    const drawer = places.find((p) => p.type === "cash_drawer" && p.station_id === till.id);
    if (!displayCase || !drawer) throw new Error("the demo till has no display case or no cash drawer");
    const managerUser = demo.users.find((u) => u.roles.includes("manager"));
    if (!managerUser) throw new Error("the demo bakery has no manager");

    const shot = (locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []) => shoot(page, locale, GUIDE, name, targets, { show });
    const open = (locale: GuideLocale, route: string) => openOn(page, cashier, locale, route);
    const chip = (locale: GuideLocale) => page.getByRole("region", { name: msg(locale, "shifts.region"), exact: true }).locator("button[data-shift-toggle]");
    const strip = page.getByTestId("shift-strip");

    try {
      // --- start of the shift: the till with no shift, then its opening count -------------------------------------------------------------
      await cashierSettleTill(admin, cashier.api, till);
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/till/");
        await shot(locale, "start-shift", [chip(locale), strip.getByRole("button", { name: msg(locale, "shifts.start"), exact: true })]);
      }
      // the Amharic till is open: its Start shift starts the shift, and the strip's Open the count leads to the count
      await strip.getByRole("button", { name: msg("am", "shifts.start"), exact: true }).click();
      const opening = await cashierShiftIn(admin, till, ["opening", "open"]);
      if (!opening || opening.status !== "opening") {
        throw new Error("the till opened without an opening count: its counting rule (Admin > System > Counting rules) is off, so the guide's start cannot be shown");
      }
      await strip.getByRole("link", { name: msg("am", "shifts.open_count"), exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/shifts/count/\\?shift=${opening.id}`));

      for (const locale of GUIDE_LOCALES) {
        const nav = await cashierOpenCount(page, cashier, locale, opening.id);
        const panel = await cashierPlace(page, nav, named(locale, displayCase));
        await shot(locale, "start-count", [
          nav,
          panel.getByRole("button", { name: msg(locale, "counts.nothing_changed"), exact: true }),
          panel.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }),
        ]);
      }

      // the drawer, declared on the (Amharic) screen as the float the last closing left
      {
        const nav = page.getByRole("navigation", { name: msg("am", "counts.places"), exact: true });
        await cashierPlace(page, nav, named("am", drawer));
        const count = await cashierDrawerCount(cashier.api, opening.id, "opening");
        const tally = tallyFor(count.cash.expected_total, Object.keys(count.cash.denominations));
        await cashierDeclare(page, "am", cashier.api, opening.id, count.id, tally);
      }
      // the notes-and-coins table runs to ten rows: these pictures are taken in a taller window
      await page.setViewportSize({ width: TABLET.width, height: 1200 });
      for (const locale of GUIDE_LOCALES) {
        const nav = await cashierOpenCount(page, cashier, locale, opening.id);
        const panel = await cashierPlace(page, nav, named(locale, drawer));
        const figures = panel.getByRole("region", { name: msg(locale, "counts.cash_figures"), exact: true });
        await expect(figures.getByText(msg(locale, "counts.cash_declared"), { exact: true })).toBeVisible();
        // the place's heading and its chips, whole above the table
        const place = panel.getByRole("heading", { level: 2, name: named(locale, drawer), exact: true });
        await shot(
          locale,
          "start-drawer",
          [
            panel.getByRole("region", { name: msg(locale, "counts.cash_denominations"), exact: true }),
            figures,
            panel.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }),
          ],
          [place],
        );
      }
      await page.setViewportSize(TABLET);
      {
        const nav = page.getByRole("navigation", { name: msg("am", "counts.places"), exact: true });
        await cashierHandIn(page, "am", nav, named("am", drawer), true);
        await cashierHandIn(page, "am", nav, named("am", displayCase), false);
      }
      await cashierShiftIn(admin, till, ["open"]);

      // --- payments: the run's own takeaway orders from the display case, served, so each closes once it is paid ---------------------------
      const menu = (await cashier.api.get<{ items: CashierMenuItem[] }>("/menu")).items.filter((i) => i.station_id === null && i.price !== null && Number(i.available) >= 6);
      const [first, second = first] = menu;
      if (!first) throw new Error("the demo display case has no product with six or more in stock to sell");
      const order = async (lines: { item: CashierMenuItem; qty: string }[]): Promise<CashierOrder> => {
        const sent = await cashier.api.post<CashierOrder>("/orders", {
          client_uuid: uuid(),
          type: "takeaway",
          send: true,
          lines: lines.map(({ item, qty }) => ({ client_uuid: uuid(), item_id: item.item_id, qty })),
        });
        for (const line of sent.lines) if (line.status === "ready") await cashier.api.post(`/order-lines/${line.id}/served`);
        return cashier.api.get<CashierOrder>(`/orders/${sent.id}`);
      };
      const twoLines = second === first ? [{ item: first, qty: "2" }] : [{ item: first, qty: "1" }, { item: second, qty: "1" }];
      const orders = {} as Record<GuideLocale, { cash: CashierOrder; split: CashierOrder }>;
      for (const locale of GUIDE_LOCALES) orders[locale] = { cash: await order(twoLines), split: await order(twoLines) };

      // the wallet the split pays with: a channel that asks for a reference and a photo, with no reference pattern (any reference passes)
      const channels = (await cashier.api.get<{ data: CashierChannel[] }>("/payment-channels")).data;
      const wallet = channels
        .filter((c) => c.code !== "cash" && c.is_enabled && c.accepted_now !== false && c.requires_photo && c.requires_reference && !c.reference_pattern)
        .sort((a, b) => a.sort - b.sort)[0];
      if (!wallet) throw new Error("the demo bakery has no wallet or bank channel that asks for a reference and a photo");

      for (const locale of GUIDE_LOCALES) {
        const { cash, split } = orders[locale];
        await open(locale, "/till/");
        const queue = page.getByRole("region", { name: msg(locale, "till.queue_title"), exact: true });
        const tab = page.getByRole("tab", { name: new RegExp(`^${escapeRe(msg(locale, "till.tab_queue"))}\\s*\\d*$`) });

        // find the order: its card in the waiting list (oldest first, so the run's orders are at its end)
        const cardName = fmt(locale, "till.take_payment_aria", { no: cash.order_no });
        const cardButton = queue.getByRole("button", { name: cardName, exact: true });
        // the inner locator of `has` is searched inside each list item, so it is rooted at the page, not at the queue
        const card = queue.getByRole("listitem").filter({ has: page.getByRole("button", { name: cardName, exact: true }) });
        await expect(card).toBeVisible();
        await cashierFit(page, card);
        await shot(locale, "pay-find", [tab, card]);
        await page.setViewportSize(TABLET);

        // its pay sheet: the amount due, the methods (cash chosen), and Complete payment, which waits until the payment is complete
        await cardButton.click();
        const sheet = page.getByRole("dialog", { name: fmt(locale, "till.pay_title", { no: cash.order_no }), exact: true });
        const complete = sheet.getByRole("button", { name: msg(locale, "till.complete"), exact: true });
        // the tip names All lines served and Void, at the top of the sheet beside the amount
        await shot(
          locale,
          "pay-method",
          [sheet.getByRole("status", { name: msg(locale, "till.amount_due"), exact: true }), sheet.getByRole("group", { name: msg(locale, "till.method"), exact: true }), complete],
          [
            sheet.getByText(msg(locale, "till.all_served"), { exact: true }),
            sheet.getByRole("button", { name: fmt(locale, "till.void_aria", { no: cash.order_no }), exact: true }),
          ],
        );

        // cash: the next hundred above the bill handed over, and the change the sheet works out
        const due = cashierCents(cash.totals.balance);
        const tendered = (Math.floor(due / 10_000) + 1) * 10_000;
        const change = cashierMoney(tendered - due);
        // the one payment's row (its title is read by screen readers only), so the change is not mistaken for another figure of the sheet
        const row = sheet.getByRole("group", { name: fmt(locale, "till.row_title", { n: 1 }), exact: true });
        const received = row.getByLabel(msg(locale, "till.cash_received"), { exact: true });
        await received.fill(String(tendered / 100));
        const changeShown = row.getByText(`${change} ${cash.currency}`, { exact: true });
        await shot(locale, "pay-change", [received, row.getByRole("group", { name: msg(locale, "till.quick_cash"), exact: true }), changeShown, complete]);
        await complete.click();
        await expect(sheet.getByText(msg(locale, "till.paid"), { exact: true })).toBeVisible();

        // the receipt: the change to give, the link and its code for the customer, Print (or why it is off), Done
        const copy = sheet.getByRole("button", { name: msg(locale, "till.receipt_link"), exact: true });
        await copy.click();
        const code = sheet.getByRole("img", { name: msg(locale, "till.receipt_qr"), exact: true });
        await expect(code).toBeVisible();
        const print = sheet
          .getByRole("button", { name: msg(locale, "till.print"), exact: true })
          .or(sheet.getByRole("button", { name: msg(locale, "till.print_off"), exact: true }));
        const done = sheet.getByRole("button", { name: msg(locale, "till.done"), exact: true });
        await page.setViewportSize({ width: TABLET.width, height: 1000 });
        await shot(locale, "pay-receipt", [sheet.getByText(fmt(locale, "till.give_change", { amount: change, currency: cash.currency }), { exact: true }), code, copy, print, done]);
        await page.setViewportSize(TABLET);
        await done.click();
        await expect(sheet).toHaveCount(0);
        await expect.poll(async () => (await cashier.api.get<CashierOrder>(`/orders/${cash.id}`)).status, { timeout: 30_000 }).toBe("closed");

        // a split: the first line's price by the wallet (its reference and the photo of its slip), the rest in cash
        await queue.getByRole("button", { name: fmt(locale, "till.take_payment_aria", { no: split.order_no }), exact: true }).click();
        const sheetB = page.getByRole("dialog", { name: fmt(locale, "till.pay_title", { no: split.order_no }), exact: true });
        const method = sheetB.getByRole("button", { name: named(locale, wallet), exact: true });
        await method.click();
        await expect(method).toHaveAttribute("aria-pressed", "true");
        const row1 = sheetB.getByRole("group", { name: fmt(locale, "till.row_title", { n: 1 }), exact: true });
        const amount = row1.getByLabel(msg(locale, "till.amount"), { exact: true });
        await amount.fill(cashierMoney(cashierCents(first.price ?? "0")));
        const reference = row1.getByLabel(field(locale, "till.reference"));
        await reference.fill(`GD${run}${locale}`.toUpperCase());
        // the slip's photo, a picture of the run's own colour (a photo the branch already holds is only a warning, but the guide shows none)
        await row1.getByLabel(msg(locale, "till.photo_file"), { exact: true }).setInputFiles({
          name: "slip.jpg",
          mimeType: "image/jpeg",
          buffer: await canvasJpeg(page, 1200, 900, 0.9, runTint(`${run}-${locale}-slip`)),
        });
        await expect(row1.getByText(msg(locale, "till.photo_attached"), { exact: true })).toBeVisible();
        await page.setViewportSize({ width: TABLET.width, height: 1100 });
        await shot(locale, "pay-photo", [method, amount, reference, row1.getByRole("img", { name: fmt(locale, "till.photo_thumb_alt", { n: 1 }), exact: true })]);

        await sheetB.getByRole("button", { name: msg(locale, "till.add_payment"), exact: true }).click();
        const row2 = sheetB.getByRole("group", { name: fmt(locale, "till.row_title", { n: 2 }), exact: true });
        await row2.getByRole("button", { name: msg(locale, "till.exact"), exact: true }).click();
        const completeB = sheetB.getByRole("button", { name: msg(locale, "till.complete"), exact: true });
        await expect(completeB).toBeEnabled();
        // two payments, the wallet's with its photo: taller than a tablet's screen, so this picture is taken in a taller window; the text starts
        // with Add a payment, which stays in it
        await page.setViewportSize({ width: TABLET.width, height: 1500 });
        await shot(
          locale,
          "pay-split",
          [
            row2,
            row2.getByRole("button", { name: msg(locale, "till.rest_of_balance"), exact: true }),
            sheetB.getByText(msg(locale, "till.left_to_pay"), { exact: true }).locator("xpath=.."),
            completeB,
          ],
          [sheetB.getByRole("button", { name: msg(locale, "till.add_payment"), exact: true })],
        );
        await completeB.click();
        await expect(sheetB.getByText(msg(locale, "till.paid"), { exact: true })).toBeVisible();
        await sheetB.getByRole("button", { name: msg(locale, "till.done"), exact: true }).click();
        await page.setViewportSize(TABLET);
      }

      // --- a refund: the cash order of each language, back from the Closed orders, approved with the demo manager's PIN --------------------
      const { short_code: managerPin } = await admin.post<{ short_code: string }>(`/users/${managerUser.id}/short-code/reset`);
      for (const locale of GUIDE_LOCALES) {
        const { cash } = orders[locale];
        await open(locale, "/till/");
        const closedTab = page.getByRole("tab", { name: msg(locale, "till.tab_closed"), exact: true });
        await closedTab.click();
        const refund = page.getByRole("button", { name: fmt(locale, "till.refund_aria", { no: cash.order_no }), exact: true });
        await shot(locale, "refund-find", [closedTab, page.getByRole("article", { name: fmt(locale, "till.closed_order", { no: cash.order_no }), exact: true }), refund]);
        await refund.click();
        const dialog = page.getByRole("dialog", { name: fmt(locale, "refund.title", { no: cash.order_no }), exact: true });
        await expect(dialog.getByText(msg(locale, "refund.loading"), { exact: true })).toHaveCount(0);
        const reason = dialog.getByLabel(field(locale, "refund.reason"));
        await reason.fill(locale === "am" ? "ደንበኛው ምርቱን መልሶ አመጣ" : "The customer brought it back");
        const pin = dialog.getByLabel(field(locale, "refund.pin"));
        await pin.fill(managerPin);
        const submit = dialog.getByRole("button", { name: msg(locale, "refund.submit"), exact: true });
        await expect(submit).toBeEnabled();
        // the lines, the amount, where it is paid back from, the reason, the PIN and Refund: a taller window
        await page.setViewportSize({ width: TABLET.width, height: 1200 });
        await shot(locale, "refund-pin", [
          dialog.getByRole("group", { name: msg(locale, "refund.lines"), exact: true }),
          dialog.getByRole("status", { name: msg(locale, "refund.amount"), exact: true }),
          reason,
          pin,
          submit,
        ]);
        await submit.click();
        await expect(dialog.getByRole("heading", { name: msg(locale, "refund.done"), exact: true })).toBeVisible();
        await dialog.getByRole("button", { name: msg(locale, "refund.close"), exact: true }).click();
        await page.setViewportSize(TABLET);
      }

      // --- end of the shift: Close shift, then the closing count with the cash declaration --------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/till/");
        // the drawer's figure ("Cash in the drawer 4,815.00") loads after the chip, beside it in the top bar, and moves it: the chip's
        // marker was drawn where the figure then stood
        await expect(page.getByRole("region", { name: msg(locale, "shifts.cash_title"), exact: true }).getByRole("button")).toBeVisible({ timeout: 30_000 });
        const toggle = chip(locale);
        await toggle.click();
        const panel = page.getByRole("region", { name: msg(locale, "shifts.region"), exact: true }).locator("[data-shift-panel]");
        await shot(locale, "end-close", [toggle, panel.getByRole("button", { name: msg(locale, "shifts.close"), exact: true })]);
      }
      // on the Amharic till, whose panel is open: Close shift, confirmed, and the strip's Open the count
      await page
        .getByRole("region", { name: msg("am", "shifts.region"), exact: true })
        .locator("[data-shift-panel]")
        .getByRole("button", { name: msg("am", "shifts.close"), exact: true })
        .click();
      const confirm = page.getByRole("dialog", { name: msg("am", "shifts.close_title"), exact: true });
      await confirm.getByRole("button", { name: msg("am", "shifts.close"), exact: true }).click();
      const closing = await cashierShiftIn(admin, till, ["counting"]);
      if (!closing) throw new Error("the till's shift did not go to its closing count");
      // the panel is still open, and while it is the count's link is there, not on the strip: one visible copy on the page
      await page.getByRole("link", { name: msg("am", "shifts.open_count"), exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/shifts/count/\\?shift=${closing.id}`));

      // the drawer, declared as expected, with a float left for the next shift
      {
        const nav = page.getByRole("navigation", { name: msg("am", "counts.places"), exact: true });
        const panel = await cashierPlace(page, nav, named("am", drawer));
        const count = await cashierDrawerCount(cashier.api, closing.id, "closing");
        const tally = tallyFor(count.cash.expected_total, Object.keys(count.cash.denominations));
        await cashierDeclare(page, "am", cashier.api, closing.id, count.id, tally);
        const float = cashierEndFloat(tallyTotalOf(tally));
        const floatField = panel.getByLabel(field("am", "counts.cash_float_left"));
        await floatField.fill(float);
        await floatField.press("Enter");
        await expect
          .poll(async () => (await cashierCount(cashier.api, closing.id, count.id)).cash?.float_left_total ?? null, { timeout: 30_000 })
          .toBe(float);
      }
      await page.setViewportSize({ width: TABLET.width, height: 1200 });
      for (const locale of GUIDE_LOCALES) {
        const nav = await cashierOpenCount(page, cashier, locale, closing.id);
        const panel = await cashierPlace(page, nav, named(locale, drawer));
        const figures = panel.getByRole("region", { name: msg(locale, "counts.cash_figures"), exact: true });
        await expect(figures.getByText(msg(locale, "counts.cash_declared"), { exact: true })).toBeVisible();
        const place = panel.getByRole("heading", { level: 2, name: named(locale, drawer), exact: true });
        await shot(locale, "end-declare", [panel.getByRole("region", { name: msg(locale, "counts.cash_denominations"), exact: true }), figures], [place]);
        await shot(
          locale,
          "end-float",
          [
            panel.getByLabel(field(locale, "counts.cash_float_left")),
            panel.getByText(msg(locale, "counts.cash_to_bank"), { exact: true }).locator("xpath=.."),
            panel.getByRole("region", { name: msg(locale, "counts.cash_channels_title"), exact: true }),
            panel.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }),
          ],
          [place],
        );
      }
      await page.setViewportSize(TABLET);
      {
        const nav = page.getByRole("navigation", { name: msg("am", "counts.places"), exact: true });
        await cashierHandIn(page, "am", nav, named("am", drawer), true);
        await cashierHandIn(page, "am", nav, named("am", displayCase), false);
      }
      // handed in: the shift waits for its approval or is locked, and the till has no running shift
      await cashierShiftIn(admin, till, ["none"]);
    } finally {
      // the till as every later spec expects it: what waits approved, and a shift open again (carried from this closing)
      // (said in the log rather than thrown, so a failure here never hides the guide's own)
      await page.setViewportSize(TABLET).catch(() => undefined);
      try {
        await resolvePendingCounts(admin, till);
        await ensureOpenShift(admin, till);
      } catch (error) {
        console.warn(`[guide cashier] the till's shift was not put back: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });

  test("bakers: a batch asked for, accepted, started, counted out and confirmed on the board, and the bakery's count at the end of the shift", async ({ page }) => {
    test.setTimeout(600_000);
    await tablet(page);
    const { admin } = await demoBakery();
    const bakery = await stationOf("bakery");
    const baker = await demoAs("bread_baker");
    const overseer = await demoAs("cake_baker");

    // the bakery's shift open (the confirm writes the batch's stock there), and nothing waiting at it that would stop its count later
    await bakersOpenBakery(admin, bakery, baker);
    const { request, product } = await bakersAsk(admin, bakery);
    // the finished goods go to a place of another station (the till's display case): its shift must be open too for the confirm
    const places = (await admin.get<{ data: { id: number; station_id: number | null }[] }>("/locations")).data;
    const outputStation = places.find((p) => p.id === request.output_location?.id)?.station_id ?? null;
    if (outputStation !== null && outputStation !== bakery.id) await ensureOpenShift(admin, { id: outputStation });
    const name = (locale: GuideLocale) => named(locale, product);
    const status = async () => (await admin.get<BakersRequest>(`/production/requests/${request.id}`)).status;

    try {
      // --- the board --------------------------------------------------------------------------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        await expect(bakersCard(page, locale, "col_requested", name(locale))).toBeVisible({ timeout: 30_000 });
        await bakersShoot(page, locale, "board-columns", [
          page.getByRole("region", { name: msg(locale, "shifts.region"), exact: true }).locator("button[data-shift-toggle]"),
          ...["col_requested", "col_in_progress", "col_pending_confirmation", "col_done_today"].map((column) =>
            page.getByRole("heading", { level: 2, name: msg(locale, `production.${column}`), exact: true }),
          ),
        ]);
      }

      // --- a request: its card, then the request card with the recipe ----------------------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const card = bakersCard(page, locale, "col_requested", name(locale));
        await bakersShoot(page, locale, "requests-card", [
          card.getByRole("button", { name: fmt(locale, "production.open", { name: name(locale) }), exact: true }),
          bakersAction(card, locale, "action_accept", name(locale)),
          card.getByRole("button", { name: fmt(locale, "production.drag_handle", { name: name(locale) }), exact: true }),
        ]);
      }
      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        await bakersCard(page, locale, "col_requested", name(locale))
          .getByRole("button", { name: fmt(locale, "production.open", { name: name(locale) }), exact: true })
          .click();
        const panel = await bakersPanel(page, locale, name(locale));
        const accept = panel.getByRole("button", { name: msg(locale, "production.accept"), exact: true });
        await bakersShoot(page, locale, "requests-open", [panel.getByRole("table"), accept]);
        if (locale === "am") {
          await accept.click();
          await expect(panel.getByRole("button", { name: msg(locale, "production.start"), exact: true })).toBeVisible({ timeout: 30_000 });
        }
      }
      await expect.poll(status, { timeout: 30_000 }).toBe("accepted");
      const accepted = await admin.get<BakersRequest>(`/production/requests/${request.id}`);
      const bakerName = accepted.assigned_to?.name ?? baker.name;

      // --- the batch: started, in the oven, counted out, waiting for the overseer ----------------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const card = bakersCard(page, locale, "col_requested", name(locale));
        const start = bakersAction(card, locale, "action_start", name(locale));
        await bakersShoot(page, locale, "batch-start", [card.getByText(fmt(locale, "production.accepted_by", { name: bakerName }), { exact: true }), start]);
        if (locale === "am") {
          await start.click();
          await expect(bakersCard(page, locale, "col_in_progress", name(locale))).toBeVisible({ timeout: 30_000 });
        }
      }
      await expect.poll(status, { timeout: 30_000 }).toBe("in_progress");

      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const card = bakersCard(page, locale, "col_in_progress", name(locale));
        await bakersShoot(page, locale, "batch-oven", [card.getByText(pattern(locale, "production.baking_for")), bakersAction(card, locale, "action_finish", name(locale))]);
      }

      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        await bakersAction(bakersCard(page, locale, "col_in_progress", name(locale)), locale, "action_finish", name(locale)).click();
        const panel = await bakersPanel(page, locale, name(locale));
        const form = panel.getByRole("form", { name: msg(locale, "production.done_form"), exact: true });
        const produced = form.getByLabel(field(locale, "production.produced"));
        const waste = form.getByLabel(field(locale, "production.waste"));
        await produced.fill("11");
        await waste.fill("1");
        const done = form.getByRole("button", { name: msg(locale, "production.done"), exact: true });
        // the panel's top too: the product's photo, its name and what is to be made (RequestDetail's first row)
        await bakersShoot(page, locale, "batch-finish", [produced, waste, done], [panel.locator(":scope > div").first()]);
        if (locale === "am") {
          await done.click();
          await expect(bakersCard(page, locale, "col_pending_confirmation", name(locale))).toBeVisible({ timeout: 30_000 });
        }
      }
      await expect.poll(status, { timeout: 30_000 }).toBe("pending_confirmation");

      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const card = bakersCard(page, locale, "col_pending_confirmation", name(locale));
        await bakersShoot(page, locale, "batch-waiting", [
          card.getByText(fmt(locale, "production.chip_made", { produced: "11", asked: BAKERS_QTY })),
          card.getByText(msg(locale, "production.next_confirm_mine"), { exact: true }),
        ]);
      }

      // --- the overseer confirms (the cake baker, overseer at the bakery) ------------------------------------------------------------------
      /** The overseer's board narrowed to the bakery (she works at two production stations, so it opens on all of them). */
      const overseerBoard = async (locale: GuideLocale): Promise<Locator> => {
        await bakersBoard(page, overseer, locale);
        const onlyBakery = page.getByRole("group", { name: msg(locale, "production.station"), exact: true }).getByRole("button", { name: named(locale, bakery), exact: true });
        await onlyBakery.click();
        await expect(onlyBakery).toHaveAttribute("aria-pressed", "true");
        return onlyBakery;
      };
      for (const locale of GUIDE_LOCALES) {
        const onlyBakery = await overseerBoard(locale);
        const card = bakersCard(page, locale, "col_pending_confirmation", name(locale));
        await bakersShoot(page, locale, "confirm-find", [onlyBakery, bakersAction(card, locale, "action_confirm", name(locale))]);
      }
      for (const locale of GUIDE_LOCALES) {
        await overseerBoard(locale);
        await bakersCard(page, locale, "col_pending_confirmation", name(locale))
          .getByRole("button", { name: fmt(locale, "production.open", { name: name(locale) }), exact: true })
          .click();
        const panel = await bakersPanel(page, locale, name(locale));
        const confirm = panel.getByRole("button", { name: msg(locale, "production.confirm"), exact: true });
        await bakersShoot(page, locale, "confirm-open", [
          panel.getByRole("listitem").filter({ hasText: fmt(locale, "production.finished_by", { name: bakerName }) }),
          confirm,
          panel.getByRole("button", { name: msg(locale, "production.send_back"), exact: true }),
        ]);
        if (locale === "am") {
          await confirm.click();
          await expect(bakersCard(page, locale, "col_done_today", name(locale))).toBeVisible({ timeout: 30_000 });
        }
      }
      await expect.poll(status, { timeout: 30_000 }).toBe("done");
    } finally {
      await bakersSettle(admin, request.id, baker, overseer);
    }

    // --- the count at the end of the shift (the bread baker counts the bakery, the cake baker co-signs) -------------------------------------
    let countId: number | null = null;
    try {
      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const region = page.getByRole("region", { name: msg(locale, "shifts.region"), exact: true });
        const toggle = region.locator("button[data-shift-toggle]");
        await toggle.click();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        const close = region.getByRole("button", { name: msg(locale, "shifts.close"), exact: true });
        await bakersShoot(page, locale, "count-close", [toggle, close]);
        if (locale === "am") {
          await close.click();
          const dialog = page.getByRole("dialog", { name: msg(locale, "shifts.close_title"), exact: true });
          await dialog.getByRole("button", { name: msg(locale, "shifts.close"), exact: true }).click();
          await expect(dialog).toHaveCount(0);
        }
      }
      await expect.poll(async () => (await currentShift(admin, bakery))?.status ?? null, { timeout: 30_000 }).toBe("counting");
      const shift = await currentShift(admin, bakery);
      if (!shift) throw new Error("the bakery has no shift to count");

      for (const locale of GUIDE_LOCALES) {
        await bakersBoard(page, baker, locale);
        const strip = page.getByTestId("shift-strip");
        await bakersShoot(page, locale, "count-open", [
          strip.getByText(msg(locale, "shifts.counting"), { exact: true }),
          strip.getByRole("link", { name: msg(locale, "shifts.open_count"), exact: true }),
        ]);
      }

      // the line the guide counts short: a few pieces, or a quarter of a kilo or a litre, of something there is plenty of
      const counts = (await baker.api.get<{ data: BakersCount[] }>(`/shifts/${shift.id}/counts`)).data;
      const count = counts.find((c) => c.type === "closing" && c.status === "draft" && !c.cash && c.lines.length > 0);
      if (!count) throw new Error("the bakery's closing has no count with lines");
      countId = count.id;
      const pick =
        count.lines.find((l) => l.item.unit === "pcs" && bakersAtLeast(l.expected_qty, 2)) ??
        count.lines.find((l) => ["g", "ml"].includes(l.item.unit) && bakersAtLeast(l.expected_qty, 1000)) ??
        count.lines.find((l) => bakersAtLeast(l.expected_qty, 2));
      if (!pick?.expected_qty) throw new Error("no line of the bakery's count has enough on the shelf to count one short");
      const counted = bakersLess(pick.expected_qty, ["g", "ml"].includes(pick.item.unit) ? "250" : "1");
      const reasons = (await baker.api.get<{ data: { id: number; requires_note: boolean }[] }>("/variance-reasons", { active: 1 })).data;
      const reason = reasons.find((r) => !r.requires_note);
      if (!reason) throw new Error("every variance reason asks for a note");
      const itemOf = (locale: GuideLocale) => (locale === "am" ? pick.item.name_am || pick.item.name_en : pick.item.name_en);

      const openCount = async (locale: GuideLocale) => {
        await openOn(page, baker, locale, `/shifts/count/?shift=${shift.id}`);
        await expect(page.getByRole("heading", { level: 1, name: msg(locale, "counts.title"), exact: true })).toBeAttached({ timeout: 30_000 });
        await expect(page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true })).toBeVisible({ timeout: 30_000 });
      };
      const settled = (locale: GuideLocale) => expect(page.getByText(msg(locale, "counts.saving"), { exact: true })).toHaveCount(0, { timeout: 30_000 });

      for (const locale of GUIDE_LOCALES) {
        await openCount(locale);
        const input = page.getByRole("textbox", { name: fmt(locale, "counts.counted_for", { item: itemOf(locale) }), exact: true });
        const why = page.getByRole("combobox", { name: fmt(locale, "counts.reason_for", { item: itemOf(locale) }), exact: true });
        if (locale === "en") {
          // typed on the screen: the figure is saved when the field is left, and the reason once it is chosen
          await input.fill(counted);
          await input.press("Enter");
          await expect(why).toBeVisible({ timeout: 30_000 });
          await why.selectOption(String(reason.id));
          await expect(why).toHaveValue(String(reason.id));
          await settled(locale);
        }
        const nothingChanged = page.getByRole("button", { name: msg(locale, "counts.nothing_changed"), exact: true });
        await bakersShoot(page, locale, "count-lines", [nothingChanged, input, why, page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true })]);
        if (locale === "am") {
          await nothingChanged.click();
          await expect(nothingChanged).toBeDisabled({ timeout: 30_000 });
          await settled(locale);
        }
      }

      for (const locale of GUIDE_LOCALES) {
        await openCount(locale);
        await page.getByRole("button", { name: msg(locale, "counts.review_button"), exact: true }).click();
        const dialog = page.getByRole("dialog", { name: msg(locale, "counts.review_title"), exact: true });
        const submit = dialog.getByRole("button", { name: msg(locale, "counts.review_submit"), exact: true });
        await expect(submit).toBeEnabled({ timeout: 30_000 });
        await bakersShoot(page, locale, "count-review", [dialog.getByText(pattern(locale, "counts.review_summary")), dialog.getByRole("listitem").filter({ hasText: itemOf(locale) }), submit]);
        if (locale === "en") {
          await dialog.getByRole("button", { name: msg(locale, "counts.review_back"), exact: true }).click();
        } else {
          await submit.click();
          await expect(dialog).toHaveCount(0, { timeout: 30_000 });
        }
      }
      // the bakery's counting rule asks for a second person (the co-sign rule starts on where the station needs an overseer, ADR 0026)
      await expect
        .poll(async () => (await admin.get<{ status: string }>(`/stock-counts/${count.id}`)).status, { timeout: 30_000, message: "the bakery's count waits for a co-signature (its co-sign rule is on)" })
        .toBe("awaiting_cosign");

      for (const locale of GUIDE_LOCALES) {
        await openOn(page, overseer, locale, `/admin/shifts/review/?count=${count.id}`);
        await expect(page.getByRole("heading", { level: 1, name: fmt(locale, "counts.count_number", { id: count.id }), exact: true })).toBeVisible({ timeout: 30_000 });
        const decide = page.getByRole("region", { name: msg(locale, "counts.decide_title"), exact: true });
        const cosign = decide.getByRole("button", { name: msg(locale, "counts.cosign"), exact: true });
        await bakersShoot(page, locale, "count-cosign", [
          decide.getByText(msg(locale, "counts.cosign_note_title"), { exact: true }),
          decide.getByLabel(field(locale, "counts.decision_note")),
          cosign,
        ]);
        if (locale === "am") {
          await cosign.click();
          await expect(page.getByText(msg(locale, "counts.done_cosigned"), { exact: true })).toBeVisible({ timeout: 30_000 });
        }
      }
    } finally {
      // the count decided by the admin (who counted none of it) and the bakery's shift open again, for the specs that follow; a failure here
      // is said in the log rather than hiding the guide's own failure
      try {
        await bakersOpenBakery(admin, bakery, baker);
      } catch (error) {
        console.warn(`[guide bakers] the bakery's shift was not put back${countId !== null ? ` (count ${countId})` : ""}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });

  test("manager: Today, approvals, a void with the PIN, transfers, purchases, the planner, payments and analytics", async ({ page }) => {
    test.setTimeout(900_000);
    await tablet(page);
    const GUIDE = "manager";
    const demo = await demoBakery();
    const manager = await demoAs("manager");
    const waiter = await demoAs("waiter");
    const chef = await demoAs("chef");
    const kitchen = await stationOf("kitchen");
    const shot = (locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []) => shoot(page, locale, GUIDE, name, targets, { show });
    const open = (locale: GuideLocale, route: string) => openOn(page, manager, locale, route);
    // the manager's PIN is their pad code (people.pad_code_pin_hint): a fresh one, as the admin gives it
    const { short_code: pin } = await demo.admin.post<{ short_code: string }>(`/users/${manager.id}/short-code/reset`);
    const scheduled: { productId: number; note: string }[] = [];
    let counted = false;
    let putBackStock: (() => Promise<void>) | null = null;
    // a scheduled request of this guide's (its product and its note) cancelled, while it is still only asked for
    const cancelScheduled = async (productId: number, asked: string) => {
      const requests = (await manager.api.get<{ data: { id: number; status: string; note?: string | null }[] }>("/production/requests", { product_item_id: productId })).data;
      for (const request of requests.filter((r) => r.status === "requested" && r.note === asked)) {
        await manager.api.post(`/production/requests/${request.id}/cancel`, { reason: "Guide pictures" }).catch(() => undefined);
      }
    };

    try {
      // --- Today --------------------------------------------------------------------------------------------------------------------
      // the text reads the Stock alerts' rows: something low on them when the demo bakery has nothing low now
      putBackStock = await managerLowStock(demo.admin);
      if (putBackStock) {
        await expect
          .poll(async () => (await manager.api.get<{ data: unknown[] }>("/reorder-list")).data.length, { timeout: 30_000, message: "something is low on the reorder list" })
          .toBeGreaterThan(0);
      }
      const low = (await manager.api.get<{ data: unknown[] }>("/reorder-list")).data.length > 0;
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/admin/");
        const sales = page.getByRole("group", { name: msg(locale, "today.kpi_sales"), exact: true });
        await expect(sales).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
        await shot(locale, "today-figures", [
          sales,
          page.getByRole("link", { name: pattern(locale, "today.compare") }),
          page.getByRole("button", { name: msg(locale, "today.export"), exact: true }),
        ]);
        const shifts = page.getByRole("region", { name: msg(locale, "today.shifts_title"), exact: true });
        await expect(shifts.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
        const stock = page.getByRole("region", { name: msg(locale, "today.stock_title"), exact: true });
        if (low) await expect(stock.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
        await shot(locale, "today-floor", [stock, shifts]);
      }
      // the reorder rule as it was, so nothing stays low for the pictures and the specs after these
      if (putBackStock) {
        const putBack = putBackStock;
        putBackStock = null;
        await putBack();
      }

      // --- a void approved with the manager's PIN, on Admin > Orders: one unpaid order for each language ----------------------------------
      await ensureOpenShift(demo.admin, kitchen);
      for (const locale of GUIDE_LOCALES) {
        const order = await managerOrderToVoid(waiter);
        const no = String(order.order_no);
        await open(locale, "/admin/orders/");
        await page.getByRole("button", { name: fmt(locale, "adminOrders.open_order", { no }), exact: true }).click();
        const timeline = page.getByRole("region", { name: fmt(locale, "adminOrders.timeline", { no }), exact: true });
        await timeline.getByRole("button", { name: fmt(locale, "adminOrders.void_aria", { no }), exact: true }).click();
        const dialog = page.getByRole("dialog", { name: fmt(locale, "till.void_title", { no }), exact: true });
        const reason = dialog.getByLabel(field(locale, "till.void_reason"));
        await reason.fill(locale === "am" ? "ደንበኛው ትዕዛዙን ሰረዘ" : "The customer left before it was made");
        const pinField = dialog.getByLabel(field(locale, "till.void_pin"));
        await pinField.fill(pin);
        const submit = dialog.getByRole("button", { name: msg(locale, "till.void_submit"), exact: true });
        await shot(locale, "approvals-void", [reason, pinField, submit]);
        await submit.click();
        await expect(dialog).toHaveCount(0, { timeout: 30_000 });
        await expect.poll(async () => (await manager.api.get<{ status: string }>(`/orders/${order.id}`)).status, { timeout: 30_000 }).toBe("voided");
      }

      // --- a transfer the chef asked for, confirmed from the store ----------------------------------------------------------------------
      const places = (await demo.admin.get<{ data: { id: number; type: string; station_id: number | null }[] }>("/locations")).data;
      const store = places.find((p) => p.type === "store");
      const kitchenPlace = places.find((p) => p.station_id === kitchen.id && p.type !== "cash_drawer");
      if (!store || !kitchenPlace) throw new Error("the demo bakery has no store or no kitchen place");
      const ingredients = (await demo.admin.get<{ data: { id: number; is_active: boolean }[] }>("/items", { kind: "ingredient" })).data.filter((i) => i.is_active);
      const stocked = (await demo.admin.get<{ data: { item_id: number; name_en: string; name_am: string; base_unit_code: string; available: string }[] }>("/stock", { location: store.id })).data
        .filter((line) => ingredients.some((i) => i.id === line.item_id))
        .map((line) => ({ ...line, weighed: line.base_unit_code === "g" || line.base_unit_code === "ml" }))
        // twice what is sent stays at the store: a kilo or a litre (1000 g or ml) sent, or one piece
        .filter((line) => Number(line.available) >= (line.weighed ? 2000 : 2))
        .map((line) => ({ ...line, qty: line.weighed ? "1000" : "1" }));
      const moved = stocked[0];
      if (!moved) throw new Error("the demo store has no ingredient in stock to send to the kitchen");
      const asked = await chef.api.post<{ id: number }>("/transfers", { client_uuid: uuid(), item_id: moved.item_id, from_location_id: store.id, to_location_id: kitchenPlace.id, qty: moved.qty });
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/admin/inventory/transfers/");
        // newest first: the chef's request is the first row of the Requested list that offers to confirm this item
        const confirmName = fmt(locale, "inventory.transfers.confirm_named", { item: named(locale, moved) });
        const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: confirmName, exact: true }) }).first();
        const confirm = row.getByRole("button", { name: confirmName, exact: true });
        await expect(confirm).toBeVisible({ timeout: 30_000 });
        // the Requested table runs past a tablet's page, Reject off its edge: a wider window shows it whole
        await wholeTables(page);
        // the whole quantity cell (the amount asked for and what the store holds under it): a ring around the second line alone crossed the first
        await shot(locale, "stock-transfer", [
          row.getByRole("cell").filter({ has: page.getByText(pattern(locale, "inventory.transfers.source_available")) }),
          confirm,
          row.getByRole("button", { name: fmt(locale, "inventory.transfers.reject_named", { item: named(locale, moved) }), exact: true }),
        ]);
        await page.setViewportSize(TABLET);
        if (locale === "am") {
          await confirm.click();
          await expect
            .poll(async () => (await demo.admin.get<{ data: { id: number; status: string }[] }>("/transfers", { per_page: 100 })).data.find((t) => t.id === asked.id)?.status, { timeout: 30_000 })
            .toBe("confirmed");
        }
      }

      // --- a delivery: a new purchase as a draft, then confirmed (English) or cancelled (Amharic) -----------------------------------------
      const supplier = (await manager.api.get<{ data: { id: number; is_active: boolean }[] }>("/suppliers")).data.find((s) => s.is_active);
      if (!supplier) throw new Error("the demo bakery has no active supplier");
      const base = moved.base_unit_code;
      const buy = base === "g" ? { unit: "kg", qty: "5", cost: "95.00" } : base === "ml" ? { unit: "L", qty: "5", cost: "60.00" } : { unit: base, qty: "10", cost: "40.00" };
      for (const [index, locale] of GUIDE_LOCALES.entries()) {
        const invoice = `INV-${run.toUpperCase()}-${index + 1}`;
        await open(locale, "/admin/inventory/purchases/");
        await page.getByRole("button", { name: msg(locale, "inventory.purchases.new"), exact: true }).click();
        const form = page.getByRole("region", { name: msg(locale, "inventory.purchases.new"), exact: true });
        const supplierField = form.getByLabel(field(locale, "inventory.purchases.supplier"));
        await expect(supplierField.locator(`option[value="${supplier.id}"]`)).toHaveCount(1, { timeout: 30_000 });
        await supplierField.selectOption(String(supplier.id));
        const invoiceField = form.getByLabel(field(locale, "inventory.purchases.invoice"));
        await invoiceField.fill(invoice);
        const item = form.getByLabel(fmt(locale, "inventory.purchases.item_line", { n: 1 }), { exact: true });
        await expect(item.locator(`option[value="${moved.item_id}"]`)).toHaveCount(1, { timeout: 30_000 });
        await item.selectOption(String(moved.item_id));
        // bought by the kilo or the litre when the item is weighed or measured (the unit list offers the item's own family of units)
        await form.getByLabel(fmt(locale, "inventory.purchases.unit_line", { n: 1 }), { exact: true }).selectOption({ label: unitWord(locale, buy.unit) });
        const qty = form.getByLabel(fmt(locale, "inventory.purchases.qty_line", { n: 1 }), { exact: true });
        await qty.fill(buy.qty);
        const cost = form.getByLabel(fmt(locale, "inventory.purchases.cost_line", { n: 1 }), { exact: true });
        await cost.fill(buy.cost);
        const save = form.getByRole("button", { name: msg(locale, "inventory.purchases.save_draft"), exact: true });
        await shot(locale, "stock-purchase", [supplierField, invoiceField, item, qty, cost, save]);
        await save.click();
        const detail = page.getByRole("region", { name: fmt(locale, "inventory.purchases.detail", { label: invoice }), exact: true });
        const confirm = detail.getByRole("button", { name: msg(locale, "inventory.purchases.confirm"), exact: true });
        const cancel = detail.getByRole("button", { name: msg(locale, "inventory.purchases.cancel"), exact: true });
        await shot(locale, "stock-receive", [confirm, detail.getByRole("button", { name: msg(locale, "inventory.purchases.edit_lines"), exact: true }), cancel]);
        if (locale === "en") {
          await confirm.click();
          await expect(detail.getByText(msg(locale, "inventory.purchases.confirmed_note"), { exact: true })).toBeVisible({ timeout: 30_000 });
        } else {
          await cancel.click();
          const sure = page.getByRole("dialog", { name: msg(locale, "inventory.purchases.cancel_title"), exact: true });
          await sure.getByRole("button", { name: msg(locale, "inventory.purchases.cancel_confirm"), exact: true }).click();
          await expect(detail.getByText(msg(locale, "inventory.purchases.cancelled_note"), { exact: true })).toBeVisible({ timeout: 30_000 });
        }
      }

      // --- the planner: a request scheduled for tomorrow morning in each language (cancelled at the end), and the open requests ----------
      const products = (
        await manager.api.get<{ data: { id: number; name_en: string; name_am: string; is_active: boolean; fulfilment: string; production_station_id: number | null }[] }>("/items", { kind: "product" })
      ).data.filter((p) => p.is_active && p.fulfilment === "to_stock" && p.production_station_id !== null);
      const product = products[0];
      if (!product) throw new Error("the demo bakery has no product made in batches");
      // each language's own request, with a note in its language, so the Amharic open requests mark the Amharic one
      const notes: Record<GuideLocale, string> = { en: "For the morning display case", am: "ለጠዋቱ ማሳያ" };
      // one language at a time: its request scheduled, the open requests with it, then cancelled, so the other language's pictures never
      // show it (a run stopped half way left its own too)
      for (const locale of GUIDE_LOCALES) await cancelScheduled(product.id, notes[locale]);
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/admin/planner/");
        const form = page.getByRole("region", { name: msg(locale, "planner.schedule_title"), exact: true });
        const productField = form.getByLabel(field(locale, "planner.field_product"));
        await expect(productField.locator(`option[value="${product.id}"]`)).toHaveCount(1, { timeout: 30_000 });
        await productField.selectOption(String(product.id));
        const qty = form.getByLabel(field(locale, "planner.field_qty"));
        await qty.fill("24");
        const due = form.getByLabel(field(locale, "planner.field_due"));
        await due.fill(`${managerDay(1)}T06:00`);
        const priority = form.getByLabel(field(locale, "planner.field_priority"));
        await priority.selectOption("high");
        const noteField = form.getByLabel(field(locale, "planner.field_note"));
        await noteField.fill(notes[locale]);
        // the field typed last keeps its red focus ring, which reads as a marker without a number
        await noteField.blur();
        const schedule = form.getByRole("button", { name: msg(locale, "planner.schedule"), exact: true });
        await shot(locale, "plan-schedule", [productField, qty, due, priority, schedule]);
        await schedule.click();
        await expect(form.getByText(fmt(locale, "planner.scheduled", { name: named(locale, product) }), { exact: true })).toBeVisible({ timeout: 30_000 });
        scheduled.push({ productId: product.id, note: notes[locale] });

        await open(locale, "/admin/planner/");
        const list = page.getByRole("region", { name: msg(locale, "planner.open_title"), exact: true });
        const row = list.getByRole("row").filter({ hasText: notes[locale] }).filter({ hasText: named(locale, product) }).first();
        await shot(locale, "plan-open", [row, page.getByText(msg(locale, "planner.assign_needs_people"), { exact: true })]);
        await cancelScheduled(product.id, notes[locale]);
      }

      // --- payments: the reconciliation, and a payment verified against the statement ---------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/admin/payments/reconciliation/");
        await expect(page.getByText(msg(locale, "adminPayments.reconciliation.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
        const range = page.getByRole("search", { name: msg(locale, "adminPayments.reconciliation.filters"), exact: true });
        const day = page.getByRole("region", { name: pattern(locale, "adminPayments.reconciliation.day") }).first();
        await expect(day).toBeVisible({ timeout: 30_000 });
        // a day's table (and the totals under it) runs past a tablet's page: a wider window shows them whole
        await wholeTables(page);
        await shot(locale, "money-reconcile", [
          range.getByLabel(field(locale, "adminPayments.reconciliation.from")),
          range.getByLabel(field(locale, "adminPayments.reconciliation.channel")),
          range.getByRole("button", { name: msg(locale, "adminPayments.reconciliation.apply"), exact: true }),
          day,
        ]);
        await page.setViewportSize(TABLET);
      }
      const recorded = (
        await manager.api.get<{ data: { id: number; reference_no?: string | null; receipt: unknown; actions?: string[] }[] }>("/payments", { status: "recorded", limit: 200 })
      ).data.filter((p) => p.actions?.includes("verify") && p.actions.includes("dispute"));
      // a payment the demo bakery was seeded with (reference SEED-yymmdd-n, DemoTill) and its real receipt photo first; then any with a receipt
      const checked = recorded.find((p) => /^SEED-\d{6}-\d+$/.test(p.reference_no ?? "") && p.receipt) ?? recorded.find((p) => p.receipt) ?? recorded[0];
      if (!checked) throw new Error("the demo bakery has no recorded payment to verify");
      for (const locale of GUIDE_LOCALES) {
        await open(locale, `/admin/payments/?payment=${checked.id}`);
        const dialog = page.getByRole("dialog", { name: fmt(locale, "adminPayments.detail.title", { id: checked.id }), exact: true });
        const verify = dialog.getByRole("button", { name: msg(locale, "adminPayments.detail.verify"), exact: true });
        const noteField = dialog.getByLabel(field(locale, "adminPayments.detail.note"));
        await noteField.fill(locale === "am" ? "የባንክ መግለጫ መስመር 14" : "Bank statement, line 14");
        // the facts, the photo and the two decisions run past a tablet's height: this picture is taken in a taller window
        await page.setViewportSize({ width: TABLET.width, height: 1100 });
        await shot(locale, "money-verify", [noteField, verify, dialog.getByRole("button", { name: msg(locale, "adminPayments.detail.dispute"), exact: true })]);
        await page.setViewportSize(TABLET);
        if (locale === "am") {
          await verify.click();
          await expect(dialog.getByText(msg(locale, "adminPayments.detail.verified"), { exact: true })).toBeVisible({ timeout: 30_000 });
        }
      }

      // --- analytics: the last 7 days -----------------------------------------------------------------------------------------------------
      for (const locale of GUIDE_LOCALES) {
        await managerWeekBuilt(demo.admin);
        await open(locale, "/admin/analytics/");
        const week = page.getByRole("button", { name: msg(locale, "analytics.range.preset_7"), exact: true });
        await week.click();
        await expect(week).toHaveAttribute("aria-pressed", "true");
        const revenue = page.getByRole("group", { name: msg(locale, "analytics.kpi.revenue"), exact: true });
        await expect(revenue).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
        // the freshness feed answered (its chip: Updated just now, or so many minutes ago), then its notices gone (A rebuild is running, Not
        // calculated yet); a picture with one is still taken, and the log says so. Checked before the feed's first answer, a notice that is
        // not there yet passed at once and then showed in the picture.
        await expect(page.getByText(pattern(locale, "analytics.fresh.now")).or(page.getByText(pattern(locale, "analytics.fresh.minutes"))).first())
          .toBeVisible({ timeout: 30_000 })
          .catch(() => console.warn(`[guide manager] reports-analytics (${locale}): the freshness chip did not show`));
        for (const notice of [msg(locale, "analytics.fresh.running"), msg(locale, "analytics.stale.title"), msg(locale, "analytics.stale.today")]) {
          await expect(page.getByText(notice, { exact: true }))
            .toHaveCount(0, { timeout: 90_000 })
            .catch(() => console.warn(`[guide manager] reports-analytics (${locale}): "${notice}" still shows`));
        }
        // Overview has no Export group (its title row holds only the freshness chip; the exports are on Sales, Payment methods, Products,
        // Stations, Staff and Shifts), so the picture marks the four controls Overview has
        await shot(locale, "reports-analytics", [
          page.getByRole("navigation", { name: msg(locale, "analytics.sections"), exact: true }),
          week,
          page.getByRole("checkbox", { name: msg(locale, "analytics.overview.compare"), exact: true }),
          revenue,
        ]);
      }

      // --- approving a count: the kitchen's closing count that differs, last (it closes the kitchen's shift) ----------------------------
      const { countId } = await managerPendingCount(chef, demo.admin, kitchen);
      counted = true;
      for (const locale of GUIDE_LOCALES) {
        await open(locale, "/admin/shifts/");
        const review = page.getByRole("link", { name: fmt(locale, "counts.review_link_approve", { id: countId }), exact: true });
        const row = page.getByRole("listitem").filter({ has: review });
        await shot(locale, "approvals-queue", [row.getByText(msg(locale, "counts.stage_waiting_approval_badge"), { exact: true }), review]);

        await open(locale, `/admin/shifts/review/?count=${countId}`);
        await expect(page.getByRole("heading", { level: 1, name: fmt(locale, "counts.count_number", { id: countId }) })).toBeVisible({ timeout: 30_000 });
        // the lines that differ come first
        const lines = page.getByRole("region", { name: msg(locale, "counts.side_title"), exact: true });
        await shot(locale, "approvals-lines", [lines.getByRole("row").nth(1)]);
        const decide = page.getByRole("region", { name: msg(locale, "counts.decide_title"), exact: true });
        const approve = decide.getByRole("button", { name: msg(locale, "counts.approve"), exact: true });
        const decisionNote = decide.getByLabel(field(locale, "counts.decision_note"));
        await decisionNote.fill(locale === "am" ? "ከኋላ መደርደሪያ ተገኘ" : "Found on the back shelf");
        await shot(locale, "approvals-approve", [decisionNote, approve, decide.getByRole("button", { name: msg(locale, "counts.reject"), exact: true })]);
        if (locale === "am") {
          await approve.click();
          await expect(page.getByText(msg(locale, "counts.done_approved"), { exact: true })).toBeVisible({ timeout: 30_000 });
        }
      }
    } finally {
      // the low stock put back, the scheduled requests cancelled, the kitchen's count decided and its shift open again, for the guides and
      // specs after this one
      if (putBackStock) await putBackStock().catch((error: unknown) => console.warn(`[guide manager] the reorder rule was not put back: ${String(error)}`));
      for (const { productId, note: asked } of scheduled) await cancelScheduled(productId, asked).catch(() => undefined);
      if (counted) await resolvePendingCounts(demo.admin, kitchen).catch((error: unknown) => console.warn(`[guide manager] the kitchen's count was not decided: ${String(error)}`));
      await ensureOpenShift(demo.admin, kitchen).catch((error: unknown) => console.warn(`[guide manager] the kitchen's shift was not opened again: ${String(error)}`));
    }
  });

  test("admin: Today, approvals, people, devices, the System page and the audit log", async ({ page }) => {
    test.setTimeout(600_000);
    await tablet(page);
    const GUIDE = "admin";
    const demo = await demoBakery();
    const adminUser = demo.users.find((u) => u.roles.includes("admin"));
    const waiter = demo.users.find((u) => u.roles.includes("waiter"));
    if (!adminUser || !waiter) throw new Error("the demo bakery has no admin or no waiter");
    const shot = (locale: GuideLocale, name: string, targets: Locator[], show: Locator[] = []) => shoot(page, locale, GUIDE, name, targets, { show });
    const open = (locale: GuideLocale, route: string) => openOn(page, { api: demo.admin }, locale, route);

    // --- Today: the shifts and the system at a glance ---------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/");
      const shifts = page.getByRole("region", { name: msg(locale, "today.shifts_title"), exact: true });
      const system = page.getByRole("region", { name: msg(locale, "today.system_title"), exact: true });
      await expect(shifts.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
      await expect(system.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
      await shot(locale, "daily-today", [shifts, system, system.getByRole("link", { name: msg(locale, "today.system_open"), exact: true })]);
    }

    // --- the counts waiting for a decision (whatever the demo bakery holds now) ----------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/shifts/");
      const queue = page.getByRole("region", { name: msg(locale, "counts.queue_title"), exact: true });
      await expect(queue.getByText(msg(locale, "counts.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
      await shot(locale, "daily-approvals", [queue]);
    }

    // --- people: a person's Manage drawer (who can sign in, a new pad code) ---------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      await page.getByRole("button", { name: fmt(locale, "people.manage_named", { name: waiter.name }), exact: true }).click();
      const drawer = page.getByRole("dialog", { name: fmt(locale, "people.manage_title", { name: waiter.name }) });
      const signIn = drawer.getByRole("checkbox", { name: msg(locale, "people.can_sign_in"), exact: true });
      const code = drawer.getByRole("button", { name: new RegExp(`^(${escapeRe(msg(locale, "people.pad_code_make"))}|${escapeRe(msg(locale, "people.pad_code_replace"))})$`) });
      // the drawer's details and its pad code are a whole drawer apart: this picture is taken in a taller window, so both are in it, under
      // the drawer's header (the person's name), which stays in the picture
      await page.setViewportSize({ width: TABLET.width, height: 1500 });
      // the line under Give a new pad code (when the person has a code), kept whole at the picture's foot
      await expect(code).toBeVisible({ timeout: 30_000 });
      const hint = drawer.getByText(msg(locale, "people.pad_code_replace_hint"), { exact: true });
      await shot(locale, "people-manage", [signIn, code], [drawer.getByRole("heading", { level: 2, name: waiter.name, exact: true }), ...((await hint.count()) > 0 ? [hint] : [])]);
      await page.setViewportSize(TABLET);
    }

    // --- devices: a spare tablet of this run revoked ------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      const spare = await adminSpareDevice(demo.admin, locale === "am" ? "ተጨማሪ ታብሌት" : "Spare tablet");
      await open(locale, "/admin/people/devices/");
      const list = page.getByRole("region", { name: msg(locale, "devices.list"), exact: true });
      const row = list.getByRole("row").filter({ hasText: spare.code });
      const revoke = row.getByRole("button", { name: msg(locale, "devices.revoke"), exact: true });
      await shot(locale, "devices-list", [row.getByText(msg(locale, "devices.active"), { exact: true }), row.getByRole("button", { name: msg(locale, "devices.rename"), exact: true }), revoke]);
      await revoke.click();
      const dialog = page.getByRole("dialog", { name: fmt(locale, "devices.revoke_title", { name: spare.name }), exact: true });
      const confirm = dialog.getByRole("button", { name: msg(locale, "devices.revoke_confirm"), exact: true });
      await shot(locale, "devices-revoke", [confirm]);
      await confirm.click();
      await expect(row.getByText(msg(locale, "devices.revoked"), { exact: true })).toBeVisible({ timeout: 30_000 });
    }

    // --- the System page: the scheduler, the backups and the background jobs ---------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/system/");
      await expect(page.getByText(msg(locale, "system.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
      await shot(locale, "system-health", [page.getByTestId("system-scheduler"), page.getByTestId("system-backups"), page.getByTestId("system-queue")]);
    }

    // --- the audit log: the admin's own writes, the newest opened ------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/audit/");
      const filters = page.getByRole("search", { name: msg(locale, "audit.filters.title"), exact: true });
      const person = filters.getByLabel(field(locale, "audit.filters.person"));
      await expect(person.locator(`option[value="${adminUser.id}"]`)).toHaveCount(1, { timeout: 30_000 });
      await person.selectOption(String(adminUser.id));
      const apply = filters.getByRole("button", { name: msg(locale, "audit.filters.apply"), exact: true });
      await apply.click();
      await expect(page).toHaveURL(new RegExp(`[?&]actor_id=${adminUser.id}(?:&|$)`), { timeout: 30_000 });
      // Apply leaves the form it was pressed in on the page beside the new one (AuditScreen keys FilterForm and AuditList with the same
      // key, so the old form is never removed): the filtered page is opened afresh, with one form, the person still chosen
      await page.reload();
      await expect(person).toHaveValue(String(adminUser.id), { timeout: 30_000 });
      const first = page.getByRole("button", { name: pattern(locale, "audit.list.open_aria") }).first();
      await expect(first).toBeVisible({ timeout: 30_000 });
      // the log's table is wider than a tablet's page, Open off its edge: a wider window shows it whole
      await wholeTables(page);
      await shot(locale, "audit-filter", [person, filters.getByLabel(field(locale, "audit.filters.action")), apply, first]);
      await page.setViewportSize(TABLET);
      await first.click();
      const entry = page.getByRole("dialog", { name: pattern(locale, "audit.entry.title") });
      // "Before and after" (a change) or "Recorded values" (a new row): the heading over the entry's values
      const values = entry.getByRole("heading", { level: 3, name: new RegExp(`^(${escapeRe(msg(locale, "audit.entry.diff"))}|${escapeRe(msg(locale, "audit.entry.recorded"))})$`) });
      await shot(locale, "audit-entry", [values, entry.getByRole("button", { name: msg(locale, "audit.entry.close"), exact: true })]);
      await page.keyboard.press("Escape");
    }
  });
});
