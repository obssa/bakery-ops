import type { Role } from "../api/types";

// "Who does what" in the Help (ADR 0034): which of the system's screens each role opens by default. It mirrors the API's permission matrix
// (PermissionRegistry::MATRIX) through the web's access table (lib/access.ts ROUTES); e2e/p6/screens-help-logic.spec.ts reads the matrix and
// fails when a cell here says otherwise, so the Help never promises a screen a role cannot open.

export const HELP_SCREENS = ["pad", "till", "kds_kitchen", "kds_bar", "production", "count", "admin"] as const;
export type HelpScreen = (typeof HELP_SCREENS)[number];

/** The page of each column, as lib/access.ts names it. */
export const SCREEN_ROUTE: Readonly<Record<HelpScreen, string>> = {
  pad: "/pad",
  till: "/till",
  kds_kitchen: "/kds/kitchen",
  kds_bar: "/kds/bar",
  production: "/production",
  count: "/shifts/count",
  admin: "/admin",
};

/** yes: opens it; station: opens it only at a station they work at (the kitchen or bar display); no: does not. */
export type Access = "yes" | "station" | "no";

export const HELP_ROLES: readonly Role[] = ["admin", "manager", "cashier", "waiter", "chef", "barista", "cake_baker", "bread_baker"];

export const ROLE_SCREENS: Readonly<Record<Role, Readonly<Record<HelpScreen, Access>>>> = {
  admin: { pad: "yes", till: "yes", kds_kitchen: "yes", kds_bar: "yes", production: "yes", count: "yes", admin: "yes" },
  manager: { pad: "yes", till: "yes", kds_kitchen: "yes", kds_bar: "yes", production: "yes", count: "yes", admin: "yes" },
  cashier: { pad: "yes", till: "yes", kds_kitchen: "no", kds_bar: "no", production: "yes", count: "yes", admin: "yes" },
  waiter: { pad: "yes", till: "no", kds_kitchen: "no", kds_bar: "no", production: "no", count: "no", admin: "yes" },
  chef: { pad: "no", till: "no", kds_kitchen: "station", kds_bar: "station", production: "yes", count: "yes", admin: "yes" },
  barista: { pad: "no", till: "no", kds_kitchen: "station", kds_bar: "station", production: "yes", count: "yes", admin: "yes" },
  cake_baker: { pad: "no", till: "no", kds_kitchen: "no", kds_bar: "no", production: "yes", count: "yes", admin: "yes" },
  bread_baker: { pad: "no", till: "no", kds_kitchen: "no", kds_bar: "no", production: "yes", count: "yes", admin: "yes" },
};
