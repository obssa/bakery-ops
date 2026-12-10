import { expect, type Page } from "@playwright/test";
import { placeDevice } from "./devices";

// Page helpers for the waiter pad, shared by the step 1.6 specs (p1-shortfall, the pad lock test, and the full
// p1-order-flow of step 1.6c). They select by role and accessible name only.
//
// POST /login is throttled (10 a minute per address) and a gate run signs in many times, so the pad flows start from
// a device that is already signed in as the pad account: the token of the fixture's API session is put where the app
// keeps it (ADR 0007). The sign-in form itself is exercised by the kitchen display flow and the admin smoke tests.

const TOKEN_KEY = "bakery-ops.token";

/**
 * Opens a page (English by default) on a device that is already signed in as `account`: the token of its API session is
 * placed where the app keeps it (ADR 0007). Used by every role of the full order flow (kitchen, bar, till, admin). The page
 * runs on the device enrolled for the account's role (step 5.1b, devices.ts), or on `options.device` (a tablet a flow enrols).
 */
export async function openAs(page: Page, account: { token: string | null; device?: string }, path: string, options: { device?: string } = {}) {
  const token = account.token;
  if (!token) throw new Error("the account has no API session");
  await page.addInitScript(
    ([key, value]) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // storage blocked: the test fails visibly on the sign-in page
      }
    },
    [TOKEN_KEY, token],
  );
  const device = options.device ?? account.device;
  if (device) await placeDevice(page, device);
  await page.goto(path);
}

/** Opens the pad page (English) on a device signed in as the pad account. */
export async function openPad(page: Page, account: { api: { token: string | null } }, path = "en/pad/", options: { device?: string } = {}) {
  await openAs(page, account.api, path, options);
}

/**
 * The pad lock screen's labels in the page language (English by default; an Amharic page passes am.json's). Since ADR 0035 the lock
 * screen has two steps: "Who are you?" (a button per person holding a pad code) and the keypad, headed with the chosen name.
 */
export interface PadLabels {
  /** the first step's heading (pad.who_title) */
  who: string;
  /** the keypad's unlock button (pad.unlock) */
  unlock: string;
  /** the keypad's way back to the names (pad.back_to_names) */
  back: string;
}

export const PAD_EN: PadLabels = { who: "Who are you?", unlock: "Unlock", back: "Back to the names" };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The heading of the lock screen's first step, "Who are you?" (the pad is locked and nobody is picked yet). */
export function lockHeading(page: Page, labels: Partial<PadLabels> = {}) {
  return page.getByRole("heading", { name: labels.who ?? PAD_EN.who, exact: true });
}

/** The button of `name` on the "Who are you?" step: named for the person, with ", locked" (or its Amharic) after it while they are locked. */
export function personButton(page: Page, name: string) {
  // inside the page's main part: the header's account button carries the signed-in pad account's name too
  return page.getByRole("main").getByRole("button", { name: new RegExp(`^${escapeRegExp(name)}(?:$|[,፣])`) });
}

/** The keypad's heading for `name` ("Enter your code, {name}" in either language): the keypad is that person's. */
export function keypadHeading(page: Page, name: string) {
  return page.getByRole("heading", { name: new RegExp(escapeRegExp(name)) });
}

/**
 * Types `code` for the person `name` and presses the unlock button: on the "Who are you?" step it picks the name first; on someone
 * else's keypad it goes back to the names first; on that person's keypad (after a wrong code) it types straight away.
 */
export async function typeCode(page: Page, name: string, code: string, labels: Partial<PadLabels> = {}) {
  const { unlock, back } = { ...PAD_EN, ...labels };
  const keypad = keypadHeading(page, name);
  if (!(await keypad.isVisible())) {
    const toNames = page.getByRole("button", { name: back, exact: true });
    if (await toNames.isVisible()) await toNames.click();
    await personButton(page, name).click();
    await expect(keypad).toBeVisible();
  }
  for (const digit of code) await page.getByRole("button", { name: digit, exact: true }).click();
  await page.getByRole("button", { name: unlock, exact: true }).click();
}

/** Opens /pad (English) as the pad account and unlocks it as the waiter: their name, then their short code. */
export async function openPadAndUnlock(page: Page, who: { api: { token: string | null }; name: string; shortCode: string }) {
  await openPad(page, who);
  await expect(page).toHaveURL(/\/app\/en\/pad\/$/, { timeout: 30_000 });
  await expect(lockHeading(page)).toBeVisible({ timeout: 30_000 });
  await typeCode(page, who.name, who.shortCode);
  await expect(page.getByText(`Acting: ${who.name}`)).toBeVisible({ timeout: 30_000 });
}

/**
 * Unlocks the pad again when it idle-locked while the test waited (the pad locks after 60 s without a touch, IDLE_LOCK_MS in
 * src/lib/acting.ts; on the live host a flow waits longer than that for the cron-drained queue). Picks the name and types the short code
 * only when the lock screen shows, so it is safe to call whenever the pad may or may not have locked. Call it right before a pad
 * assertion that follows a long wait.
 */
export async function ensureUnlocked(page: Page, who: { name: string; shortCode: string }) {
  const lock = lockHeading(page);
  const acting = page.getByText(`Acting: ${who.name}`);
  await expect(lock.or(acting)).toBeVisible({ timeout: 30_000 });
  if (await lock.isVisible()) {
    await typeCode(page, who.name, who.shortCode);
    await expect(acting).toBeVisible({ timeout: 30_000 });
  }
}

/**
 * Chooses the order's table (step 6.3a): the order panel's "Change" opens the "Tables" sheet, and the table's button, named as before
 * ("Table T1, free"), chooses it and closes the sheet. The same on the pad and on the till's "New order" tab. Labels in English by
 * default.
 */
export async function chooseTable(page: Page, code: string, labels: { change: string; sheet: string; table: string } = { change: "Change the table or the order type", sheet: "Tables", table: `Table ${code}` }) {
  await page.getByRole("button", { name: labels.change }).click();
  const sheet = page.getByRole("dialog", { name: labels.sheet });
  await sheet.getByRole("button", { name: labels.table }).click();
  await expect(sheet).toHaveCount(0);
}

/** Opens the waiter's open orders (step 6.3a: the top bar's "My orders · N" opens them in a drawer) and returns the drawer. */
export async function openMyOrders(page: Page) {
  await page.getByRole("button", { name: /^My orders/ }).click();
  const drawer = page.getByRole("dialog", { name: "My orders" });
  await expect(drawer).toBeVisible();
  return drawer;
}

/** Closes the drawer of the waiter's open orders, back to the menu and the order. */
export async function closeMyOrders(page: Page) {
  await page.getByRole("dialog", { name: "My orders" }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "My orders" })).toHaveCount(0);
}
