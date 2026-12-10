import { test, expect } from "@playwright/test";
import am from "../../messages/am.json";
import { freshDevice } from "../support/devices";
import { requireAdmin } from "../support/env";
import { buildStationFixture, buildTillStaff, clearStaleOrders } from "../support/fixture";
import { closeMyOrders, lockHeading, openMyOrders, openPad, openPadAndUnlock, personButton, typeCode } from "../support/pad";

// Phase 1 gate project p1-order-flow, the pad lock screen (step 1.6b; the full flow arrives in step 1.6c). A shared pad
// is signed in as the pad account and locked; a waiter picks their name and types their short code (docs/architecture.md
// section 6, "Waiter pad"; ADR 0035):
// - a wrong code is refused in the page language; five wrong codes lock that waiter only (the lock is the person's, not the
//   tablet's): the pad says for how long, in English and in Amharic, and another person still unlocks the same pad;
// - a manager's PIN clears the lock on the pad ("A manager can clear it"), a waiter's PIN is refused, and the waiter then unlocks;
// - after 60 s without a touch the pad locks: the waiter name and the cart leave the screen; the same waiter's name and code
//   bring that waiter's parked cart back.

const WRONG = "987654"; // six digits: generated codes have four, so this never belongs to anybody

test.describe("p1 order flow: pad lock", () => {
  test("five wrong codes lock that waiter only, another person still unlocks, and a manager's PIN clears it @live", async ({ page }) => {
    test.setTimeout(180_000);
    const credentials = requireAdmin(test.skip);
    await clearStaleOrders(credentials);
    // the fixture resets the waiter's code, which also lifts a lock an earlier failed run may have left on them
    const fixture = await buildStationFixture(credentials, "kitchen");
    const { manager } = await buildTillStaff(credentials);
    const waiter = fixture.waiter;

    // a pad of its own (step 5.1b), so this flow's sessions stay off the run's waiter device
    await openPad(page, waiter, "en/pad/", { device: await freshDevice(fixture.admin, "lockout") });
    await expect(lockHeading(page)).toBeVisible({ timeout: 30_000 });

    await typeCode(page, waiter.name, WRONG);
    await expect(page.getByRole("alert").filter({ hasText: "That short code is not right." })).toBeVisible();
    for (let attempt = 2; attempt <= 5; attempt++) await typeCode(page, waiter.name, WRONG);

    // the fifth wrong code locks the waiter: the keypad gives way to how long the lock runs and the way to clear it
    const locked = page.getByRole("alert").filter({ hasText: /Your code is locked for \d+ minutes?\./ });
    await expect(locked).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Unlock", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "A manager can clear it" })).toBeVisible();

    // on the names the waiter shows as locked, and another person unlocks the same pad at once
    await page.getByRole("button", { name: "Back to the names" }).click();
    await expect(page.getByRole("button", { name: `${waiter.name}, locked`, exact: true })).toBeVisible();
    await typeCode(page, manager.name, manager.pin);
    await expect(page.getByText(`Acting: ${manager.name}`)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Lock pad" }).click();
    await expect(lockHeading(page)).toBeVisible();

    // the same pad on the Amharic page: the waiter's lock is said in Amharic
    await page.getByRole("link", { name: "አማርኛ" }).click();
    await expect(page).toHaveURL(/\/app\/am\/pad\/$/);
    await personButton(page, waiter.name).click();
    await expect(page.getByRole("alert").filter({ hasText: "ኮድዎ ለ" })).toBeVisible();
    await expect(page.getByRole("button", { name: am.pad.clear_lock })).toBeVisible();
    await page.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/app\/en\/pad\/$/);

    // a manager clears it on the pad: a waiter's PIN is refused, the manager's lifts the lock, and the waiter unlocks with their code
    const back = page.getByRole("button", { name: "Back to the names" });
    if (await back.isVisible()) await back.click();
    await personButton(page, waiter.name).click();
    await page.getByRole("button", { name: "A manager can clear it" }).click();
    const dialog = page.getByRole("dialog", { name: `Clear the lock of ${waiter.name}` });
    await dialog.getByLabel("Manager's or admin's PIN").fill(waiter.shortCode);
    await dialog.getByRole("button", { name: "Clear the lock" }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: "That PIN does not belong to someone allowed to approve this." })).toBeVisible();
    await dialog.getByLabel("Manager's or admin's PIN").fill(manager.pin);
    await dialog.getByRole("button", { name: "Clear the lock" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "The lock is cleared. Enter your code." })).toBeVisible();
    await typeCode(page, waiter.name, waiter.shortCode);
    await expect(page.getByText(`Acting: ${waiter.name}`)).toBeVisible({ timeout: 30_000 });
  });

  test("the pad locks after 60 s without a touch and parks the waiter cart @live", async ({ page }) => {
    test.setTimeout(120_000);
    const credentials = requireAdmin(test.skip);
    await clearStaleOrders(credentials);
    const fixture = await buildStationFixture(credentials, "kitchen");
    const product = fixture.product.name_en;

    await page.clock.install();
    await openPadAndUnlock(page, fixture.waiter);
    await page.getByRole("tab", { name: "Other" }).click();
    await page.getByRole("button", { name: `Add ${product}` }).click();
    await expect(page.getByRole("region", { name: "Cart" }).getByRole("listitem").filter({ hasText: product })).toBeVisible();

    // a touch every 40 s keeps it open
    await page.clock.fastForward(40_000);
    await openMyOrders(page);
    await closeMyOrders(page);
    await page.clock.fastForward(40_000);
    await expect(page.getByText(`Acting: ${fixture.waiter.name}`)).toBeVisible();

    // 61 s of nothing: locked, and nothing of the waiter session stays on the screen
    await page.clock.fastForward(61_000);
    await expect(lockHeading(page)).toBeVisible();
    await expect(page.getByText(`Acting: ${fixture.waiter.name}`)).toHaveCount(0);
    await expect(page.getByText(product)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Cart" })).toHaveCount(0);

    // the same waiter's name and code bring their cart back
    await typeCode(page, fixture.waiter.name, fixture.waiter.shortCode);
    await expect(page.getByText(`Acting: ${fixture.waiter.name}`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Cart" }).getByRole("listitem").filter({ hasText: product })).toBeVisible();
  });
});
