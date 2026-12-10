import type { Item, Unit } from "./api/types";
import { compareDecimal, isQuantityText, subtractDecimal, trimDecimal } from "./decimal";

// The rules of Admin > Inventory > Opening stock (components/inventory/OpeningStockScreen.tsx, ADR 0034), apart from the screen so the
// logic spec (e2e/p6/screens-setup-logic.spec.ts) can check them: which items are listed, which carry a cost of their own, the unit the
// ledger counts in, and the movement a count makes. Decimal strings throughout, never a float (ADR 0004).

/** An item that can hold stock: a live ingredient, or a live product made ahead or bought in (a product made to order holds none). */
export function stocked(item: Item): boolean {
  return item.is_active && item.deleted_at === null && (item.kind === "ingredient" || item.fulfilment !== "to_order");
}

/** An item that is bought, so it has a cost of its own (a made product's cost comes from its recipe). */
export function bought(item: Item): boolean {
  return item.kind === "ingredient" || item.fulfilment === "bought_in";
}

/** The base unit of the item's unit, what the ledger counts in (GET /stock answers in it); the unit itself when it is a base. */
export function baseUnitOf(item: Item, units: readonly Unit[]): Unit | null {
  const unit = units.find((u) => u.id === item.unit_id);
  if (!unit) return null;
  if (unit.is_base || unit.base_unit_id === null) return unit;
  return units.find((u) => u.id === unit.base_unit_id) ?? unit;
}

/**
 * The count_adjustment a count makes: what was counted less what the ledger holds, at 4 decimals and without padding ("-2.5"), or null
 * when they agree (nothing is written) or the count is not a quantity. Counting the same figure again after it was saved gives null, so
 * saving twice never doubles the stock.
 */
export function openingDelta(counted: string, onHand: string): string | null {
  const typed = counted.trim();
  if (!isQuantityText(typed)) return null;
  const delta = subtractDecimal(trimDecimal(typed), onHand, 4);
  return compareDecimal(delta, "0") === 0 ? null : trimDecimal(delta);
}
