import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import en from "../../messages/en.json";
import { uuid } from "../support/api";
import { fontsReady, settledAnimations } from "../support/a11y";
import { live, requireAdmin } from "../support/env";
import { freshDevice } from "../support/devices";
import { ensureStaff, findOrCreateStation, forgetLogins, ledgerReasonsOf, loginOnce, unitLookup } from "../support/fixture";
import { openAs } from "../support/pad";

// The first-time setup screens (ADR 0034, plan "In-app help and the setup checklist", PR 1), on the CI stack as the E2E Test Branch's admin,
// through the pages only: a New station (the store when the branch has none: it runs no shifts, so no other flow notices it), a person's work
// stations and a fresh pad code from Manage, a New stock place, and Opening stock: a count of a new ingredient at that place writes one
// count_adjustment of the difference and its opening cost, and the same count saved again writes nothing. The waiter's work stations are
// put back as they were. Captures for review at 1180 x 820, and the Opening stock page at 390 without sideways scroll.
//
// PR 2, the checklist: Today shows "Set up your bakery" to the E2E branch's admin (a branch still being set up), with the steps' progress,
// and the demo bakery, which is set up, shows none on Today while Admin > System lists all 13 steps done.

const SHOTS = path.join("test-results", "screens");
const TABLET = { width: 1180, height: 820 };
const PHONE = { width: 390, height: 844 };

interface StationRow {
  id: number;
  code: string;
  name_en: string;
}
interface UserRow {
  id: number;
  name: string;
  has_short_code: boolean;
  stations: { station_id: number; can_count: boolean; is_overseer: boolean }[];
}
interface PlaceRow {
  id: number;
  name_en: string;
  name_am: string;
  type: string;
  station_id: number | null;
}

async function capture(page: Page, name: string): Promise<void> {
  await fontsReady(page);
  await settledAnimations(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

async function noSidewaysScroll(page: Page, what: string): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, `${what} scrolls sideways`).toBeLessThanOrEqual(client);
}

test.describe("screens: the first-time setup", () => {
  test.skip(live, "CI only: the flow adds a station, a place and stock to the E2E branch");

  test("the admin adds a station, sets a person's work stations and pad code, adds a place and its opening stock", async ({ page }) => {
    test.setTimeout(300_000);
    const t = en.people;
    const ti = en.inventory;
    const credentials = requireAdmin(test.skip);
    const { api: admin } = await loginOnce(credentials.phone, credentials.password);
    const tag = uuid().slice(0, 8);
    await page.setViewportSize(TABLET);

    // 1. New station: the store when it is free, else the first free kind; with every kind made the form says so
    const before = (await admin.get<{ data: StationRow[] }>("/stations")).data;
    const kinds = ["till", "kitchen", "bar", "cake_room", "bakery", "store"];
    const free = kinds.filter((code) => !before.some((s) => s.code === code));
    await openAs(page, admin, "en/admin/people/");
    await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible({ timeout: 30_000 });
    const card = page.getByRole("region", { name: t.new_station });
    await expect(card).toBeVisible();
    if (free.length === 0) {
      await expect(card.getByText(t.all_stations_made)).toBeVisible();
    } else {
      const code = free.includes("store") ? "store" : free[0];
      await card.getByLabel(t.field_station_kind).selectOption(code);
      await expect(card.getByLabel(t.field_name_en)).not.toHaveValue("");
      await expect(card.getByLabel(t.field_name_am)).not.toHaveValue("");
      await capture(page, "setup-new-station-1180-en");
      await card.getByRole("button", { name: t.add_station }).click();
      await expect(card.getByText(/^Added the station /)).toBeVisible({ timeout: 15_000 });
      const after = (await admin.get<{ data: StationRow[] }>("/stations")).data;
      expect(after.some((s) => s.code === code), `the ${code} station was created`).toBe(true);
    }

    // 2. A person's work stations and pad code, from Manage
    const kitchen = await findOrCreateStation(admin, "kitchen");
    const waiter = await ensureStaff(admin, credentials.password, "waiter");
    const users = (await admin.get<{ data: UserRow[] }>("/users")).data;
    const earlier = users.find((u) => u.id === waiter.id)?.stations ?? [];
    try {
      await page.reload();
      await page.getByRole("button", { name: t.manage_named.replace("{name}", waiter.name) }).click();
      const drawer = page.getByRole("dialog", { name: t.manage_title.replace("{name}", waiter.name) });
      await expect(drawer).toBeVisible();
      const works = drawer.getByRole("checkbox", { name: t.works_at.replace("{station}", kitchen.name_en) });
      await works.uncheck();
      await works.check();
      await expect(drawer.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: t.works_at.replace("{station}", kitchen.name_en) }) }).getByRole("checkbox", { name: t.can_count_here })).toBeChecked();
      await drawer.getByRole("button", { name: t.save_work_stations }).click();
      await expect(drawer.getByText(t.work_stations_saved.replace("{name}", waiter.name))).toBeVisible({ timeout: 15_000 });
      const saved = (await admin.get<{ data: UserRow[] }>("/users")).data.find((u) => u.id === waiter.id);
      expect(saved?.stations.some((s) => s.station_id === kitchen.id && s.can_count)).toBe(true);

      await drawer.getByRole("button", { name: new RegExp(`^(${t.pad_code_make}|${t.pad_code_replace})$`) }).click();
      await expect(drawer.getByTestId("new-pad-code")).toHaveText(/^\d{4}$/, { timeout: 15_000 });
      await expect(drawer.getByText(t.pad_code_once)).toBeVisible();
      await capture(page, "setup-person-drawer-1180-en");
      const coded = (await admin.get<{ data: UserRow[] }>("/users")).data.find((u) => u.id === waiter.id);
      expect(coded?.has_short_code).toBe(true);

      // their details: the language their screens open in, saved alone (only what changed is sent)
      const details = drawer.getByRole("region", { name: t.details });
      await details.getByLabel(t.field_language).selectOption("am");
      await details.getByRole("button", { name: t.save_details }).click();
      await expect(details.getByText(t.details_saved.replace("{name}", waiter.name))).toBeVisible({ timeout: 15_000 });
      // read back from the list (the API has no GET /users/{id})
      const relocated = (await admin.get<{ data: { id: number; locale: string }[] }>("/users")).data.find((u) => u.id === waiter.id);
      expect(relocated?.locale).toBe("am");
      // a new password (the one they have, so the other specs still sign them in): they sign in with it
      const fresh = drawer.getByRole("region", { name: t.new_password });
      await fresh.getByLabel(t.field_password).fill(waiter.password);
      await fresh.getByRole("button", { name: t.set_password }).click();
      await expect(fresh.getByText(t.password_set.replace("{name}", waiter.name))).toBeVisible({ timeout: 15_000 });
      // the new password ended the waiter's sessions, the ones this process keeps for the other specs included
      forgetLogins(waiter.phone);
      await loginOnce(waiter.phone, waiter.password);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    } finally {
      await admin.put(`/users/${waiter.id}/stations`, { assignments: earlier });
      await admin.patch(`/users/${waiter.id}`, { locale: "en" });
    }

    // 2b. A station's names, from Edit in the stations table (put back after)
    const renamed = `${kitchen.name_en} ${tag}`;
    try {
      await page.getByRole("button", { name: t.edit_station_named.replace("{name}", kitchen.name_en) }).click();
      const editDialog = page.getByRole("dialog", { name: t.edit_station_title.replace("{name}", kitchen.name_en) });
      await expect(editDialog).toBeVisible();
      await editDialog.getByLabel(t.field_name_en).fill(renamed);
      await editDialog.getByRole("button", { name: t.save_station }).click();
      await expect(editDialog).toBeHidden({ timeout: 15_000 });
      await expect(page.getByText(t.station_edited.replace("{name}", renamed))).toBeVisible();
      const stationsNow = (await admin.get<{ data: StationRow[] }>("/stations")).data;
      expect(stationsNow.find((s) => s.id === kitchen.id)?.name_en).toBe(renamed);
    } finally {
      await admin.patch(`/stations/${kitchen.id}`, { name_en: kitchen.name_en });
    }

    // 3. New stock place: a store of its own for this run, worked from no station (so no shift rule applies to its stock)
    const placeEn = `E2E opening store ${tag}`;
    const placeAm = `የሙከራ መጋዘን ${tag}`;
    await openAs(page, admin, "en/admin/inventory/");
    await expect(page.getByRole("heading", { level: 1, name: ti.stock.title })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: ti.places.new }).click();
    const dialog = page.getByRole("dialog", { name: ti.places.new });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(ti.places.type).selectOption("store");
    await dialog.getByLabel(ti.places.station).selectOption({ label: ti.places.no_station });
    await dialog.getByLabel(ti.places.name_en).fill(placeEn);
    await dialog.getByLabel(ti.places.name_am).fill(placeAm);
    await capture(page, "setup-new-place-1180-en");
    await dialog.getByRole("button", { name: ti.places.add }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    const place = (await admin.get<{ data: PlaceRow[] }>("/locations")).data.find((p) => p.name_en === placeEn);
    expect(place, "the new place was created").toBeTruthy();
    expect(place).toMatchObject({ name_am: placeAm, type: "store", station_id: null });

    // 4. Opening stock: 2.5 kg of a new ingredient counted as 2500 g, at 0.12 birr a gram
    const unit = await unitLookup(admin);
    const nameEn = `E2E opening flour ${tag}`;
    const ingredient = await admin.post<{ id: number }>("/items", { kind: "ingredient", name_en: nameEn, name_am: `የሙከራ ዱቄት ${tag}`, unit_id: unit("kg") });
    await openAs(page, admin, "en/admin/inventory/opening/");
    await expect(page.getByRole("heading", { level: 1, name: ti.opening.title })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel(ti.stock.location).selectOption({ label: placeEn });
    await page.getByRole("searchbox", { name: ti.stock.find_item }).fill(tag);
    const counted = page.getByLabel(ti.opening.counted_named.replace("{name}", nameEn).replace("{unit}", "g"));
    await counted.fill("2500");
    await page.getByLabel(ti.opening.cost_named.replace("{name}", nameEn).replace("{unit}", "g")).fill("0.12");
    await capture(page, "setup-opening-stock-1180-en");
    await page.getByRole("button", { name: "Save 1 line" }).click();
    const row = page.getByRole("row", { name: new RegExp(nameEn) });
    await expect(row.getByText(ti.opening.saved, { exact: true })).toBeVisible({ timeout: 30_000 });
    const stock = (await admin.get<{ data: { item_id: number; on_hand: string }[] }>("/stock", { location: place!.id })).data;
    expect(stock.find((line) => line.item_id === ingredient.id)?.on_hand).toBe("2500.0000");
    expect(await ledgerReasonsOf(admin, ingredient.id, place!.id)).toEqual(["count_adjustment"]);

    // the same count again writes nothing
    await expect(row.getByText("2,500 g", { exact: true })).toBeVisible({ timeout: 15_000 });
    await counted.fill("2500");
    await page.getByRole("button", { name: "Save 1 line" }).click();
    await expect(row.getByText(ti.opening.saved, { exact: true })).toBeVisible({ timeout: 30_000 });
    expect(await ledgerReasonsOf(admin, ingredient.id, place!.id)).toEqual(["count_adjustment"]);

    await page.setViewportSize(PHONE);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: ti.opening.title })).toBeVisible({ timeout: 30_000 });
    await noSidewaysScroll(page, "Opening stock at 390");
    await capture(page, "setup-opening-stock-390-en");
  });

  test("Today shows the checklist on a branch still being set up, and none on the demo bakery, which is set up", async ({ page }) => {
    test.setTimeout(180_000);
    const t = en.setup;
    const credentials = requireAdmin(test.skip);
    const { api: admin } = await loginOnce(credentials.phone, credentials.password);
    await page.setViewportSize(TABLET);
    const snapshot = page.waitForResponse((response) => response.url().includes("/ledger?per_page=1"));
    await openAs(page, admin, "en/admin/");
    await snapshot;
    const card = page.getByRole("region", { name: t.title });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/^\d+ of 13 steps done$/)).toBeVisible();
    await expect(card.getByRole("listitem")).toHaveCount(13);
    await capture(page, "setup-checklist-today-1180-en");

    const phone = process.env.DEMO_ADMIN_PHONE ?? "";
    const password = process.env.DEMO_ADMIN_PASSWORD ?? "";
    test.skip(!phone || !password, "the demo bakery is seeded on the CI stack (e2e.yml)");
    const { api: demo } = await loginOnce(phone, password);
    const device = await freshDevice(demo, "setup");
    const demoPage = await page.context().browser()!.newPage({ viewport: TABLET });
    try {
      const read = demoPage.waitForResponse((response) => response.url().includes("/ledger?per_page=1"));
      await openAs(demoPage, demo, "en/admin/system/", { device });
      await read;
      const status = demoPage.getByRole("region", { name: t.title });
      await expect(status).toBeVisible({ timeout: 30_000 });
      await expect(status.getByText("13 of 13 steps done")).toBeVisible();
      const today = demoPage.waitForResponse((response) => response.url().includes("/ledger?per_page=1"));
      await openAs(demoPage, demo, "en/admin/", { device });
      await today;
      await demoPage.waitForTimeout(500);
      await expect(demoPage.getByRole("region", { name: t.title })).toHaveCount(0);
    } finally {
      await demoPage.close();
    }
  });
});

