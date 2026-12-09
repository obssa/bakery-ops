import type { GuideId } from "./guides";

/**
 * The part of a guide that explains each admin page (ADR 0034): PageHeader shows a "Guide" link beside the page's title that opens it.
 * `anchor` is a section id or a `<section>-<step>` id of that guide; screens-help-logic checks that each one exists and that each route
 * is a page the app lists. A page not listed here shows no link (the Help link in the menu still opens every guide).
 */
export const PAGE_GUIDES: Readonly<Record<string, { guide: GuideId; anchor: string }>> = {
  "/admin": { guide: "manager", anchor: "today" },
  "/admin/catalog": { guide: "setup", anchor: "catalog" },
  "/admin/people": { guide: "admin", anchor: "people" },
  "/admin/people/devices": { guide: "admin", anchor: "devices" },
  "/admin/orders": { guide: "manager", anchor: "approvals-void" },
  "/admin/orders/record": { guide: "manager", anchor: "approvals-void" },
  "/admin/inventory": { guide: "how-it-works", anchor: "stock" },
  "/admin/inventory/ledger": { guide: "how-it-works", anchor: "stock-moves" },
  "/admin/inventory/transfers": { guide: "manager", anchor: "stock-transfer" },
  "/admin/inventory/purchases": { guide: "manager", anchor: "stock-purchase" },
  "/admin/inventory/reorder": { guide: "manager", anchor: "stock-reorder" },
  "/admin/inventory/suppliers": { guide: "setup", anchor: "suppliers" },
  "/admin/inventory/opening": { guide: "setup", anchor: "opening" },
  "/admin/planner": { guide: "manager", anchor: "plan" },
  "/admin/shifts": { guide: "manager", anchor: "approvals" },
  "/admin/shifts/review": { guide: "manager", anchor: "approvals-decide" },
  "/admin/shifts/templates": { guide: "setup", anchor: "shifts-templates" },
  "/admin/shifts/roster": { guide: "setup", anchor: "shifts-roster" },
  "/admin/shifts/history": { guide: "how-it-works", anchor: "shifts" },
  "/admin/payments": { guide: "manager", anchor: "money" },
  "/admin/payments/reconciliation": { guide: "manager", anchor: "money-reconcile" },
  "/admin/payments/channels": { guide: "setup", anchor: "payments-channels" },
  "/admin/payments/receipts": { guide: "setup", anchor: "payments-receipt" },
  "/admin/tables": { guide: "setup", anchor: "tables" },
  "/admin/analytics": { guide: "manager", anchor: "reports" },
  "/admin/analytics/sales": { guide: "manager", anchor: "reports" },
  "/admin/analytics/channels": { guide: "manager", anchor: "reports" },
  "/admin/analytics/products": { guide: "manager", anchor: "reports" },
  "/admin/analytics/product": { guide: "manager", anchor: "reports" },
  "/admin/analytics/stations": { guide: "manager", anchor: "reports" },
  "/admin/analytics/staff": { guide: "manager", anchor: "reports" },
  "/admin/analytics/shifts": { guide: "manager", anchor: "reports" },
  "/admin/audit": { guide: "admin", anchor: "audit" },
  "/admin/system": { guide: "admin", anchor: "system" },
  "/admin/system/counting": { guide: "setup", anchor: "shifts-rules" },
};

/** The guide part for a page's path (with or without a trailing slash), or null. */
export function pageGuide(pathname: string): { guide: GuideId; anchor: string } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PAGE_GUIDES[path] ?? null;
}
