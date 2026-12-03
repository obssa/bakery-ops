import { expect, test, type Page } from "@playwright/test";
import { requireAdmin } from "../support/env";
import { loginOnce } from "../support/fixture";
import { openAs } from "../support/pad";

// Phones and tablets on the deployed site (ADR 0033; Ramin, 2026-12-04), in project p6-a11y. The full sweep (screens-responsive.spec.ts)
// reads the seeded demo bakery and runs in CI only; this smoke runs after every deploy as well (@live), read-only, as the admin of the E2E
// Test Branch: on a phone (390 px, touch) and a tablet held upright (820 px, touch), the start page and Today open and neither scrolls
// sideways. It creates nothing.

const PAGES = [
  { path: "en/", ready: (page: Page) => page.getByRole("link", { name: /Open/ }).first() },
  { path: "en/admin/", ready: (page: Page) => page.getByRole("heading", { level: 1, name: "Today" }) },
] as const;

const DEVICES = [
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true },
  { name: "tablet", viewport: { width: 820, height: 1180 }, isMobile: false },
] as const;

for (const device of DEVICES) {
  test.describe(`responsive smoke: ${device.name}`, () => {
    test.use({ viewport: device.viewport, isMobile: device.isMobile, hasTouch: true });

    test(`the start page and Today fit a ${device.name} (${device.viewport.width} px) without sideways scroll @live`, async ({ page }) => {
      test.setTimeout(120_000);
      const credentials = requireAdmin(test.skip);
      const { api } = await loginOnce(credentials.phone, credentials.password);
      let opened = false;
      for (const target of PAGES) {
        if (opened) await page.goto(target.path);
        else {
          await openAs(page, api, target.path);
          opened = true;
        }
        await expect(target.ready(page)).toBeVisible({ timeout: 30_000 });
        // let the page's late parts (figures, charts) arrive before measuring
        await page.waitForLoadState("networkidle").catch(() => undefined);
        const width = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(width.scroll, `${target.path} is ${width.scroll}px wide in a ${width.client}px window`).toBeLessThanOrEqual(width.client + 1);
      }
    });
  });
}
