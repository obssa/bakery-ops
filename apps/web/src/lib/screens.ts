// The screens of the system, in the order the shell lists them. All of them are live as of step 2.8a (the production board was
// the last one that said "available in Phase 2").
export const SCREENS = [
  { href: "/pad", key: "pad" },
  { href: "/till", key: "till" },
  { href: "/kds/kitchen", key: "kds_kitchen" },
  { href: "/kds/bar", key: "kds_bar" },
  { href: "/production", key: "production" },
  { href: "/admin", key: "admin" },
] as const;

export type ScreenNavKey = (typeof SCREENS)[number]["key"];

/** Whether `href` is the page at `pathname` or one of its pages ("/admin" is current on /admin/catalog/). */
export function isCurrent(pathname: string, href: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === href || path.startsWith(`${href}/`);
}

/**
 * The frame the shell draws around a page (step 6.2b, fresh-counter.md 3, 3.1 and 4.1). `admin`: the admin console, without the station top
 * bar (step 6.4a), draws its own sidebar frame, its `main` and the outbox's band (AdminFrame). `login`: the sign-in screen is a full-bleed split of its own, without the
 * top bar. `fill` (step 6.3a): a station screen that draws its own zones edge to edge under the top bar, the waiter pad's menu and order
 * panel (fresh-counter.md 3.2); from 1024 px it holds the rest of the window, and each zone scrolls on its own. `station`: every other page
 * sits under the station top bar in the shell's padded `main`.
 */
export type ShellFrame = "admin" | "login" | "help" | "fill" | "station";

/** The station screens drawn edge to edge (`fill`). */
const FILL_SCREENS = ["/pad"] as const;

export function frameOf(pathname: string): ShellFrame {
  if (isCurrent(pathname, "/admin")) return "admin";
  if (isCurrent(pathname, "/login")) return "login";
  // the Help pages (ADR 0034) draw their own header, open to anyone, signed in or not
  if (isCurrent(pathname, "/help")) return "help";
  if (FILL_SCREENS.some((href) => isCurrent(pathname, href))) return "fill";
  return "station";
}

/**
 * The screens drawn in kitchen night (step 6.3b, fresh-counter.md 1.6): the kitchen and bar displays, the one dark screen, read across a hot
 * room. The shell scopes the night palette to its frame on these routes only (globals.css `.kitchen-night`), so the dark ground, top bar
 * included, never reaches another screen.
 */
export function isNightScreen(pathname: string): boolean {
  return isCurrent(pathname, "/kds");
}
