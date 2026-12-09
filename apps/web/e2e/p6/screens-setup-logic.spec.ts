import { expect, test } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { canOpen, ROUTES } from "../../src/lib/access";
import type { Item, Me, Unit } from "../../src/lib/api/types";
import { baseUnitOf, bought, openingDelta, stocked } from "../../src/lib/openingStock";
import { PLACE_DEFAULTS, PLACE_TYPES, STATION_CODES, STATION_NAMES, freeStationCodes, nextPlaceType } from "../../src/lib/setupDefaults";

// The first-time setup screens (ADR 0034, plan "In-app help and the setup checklist", PR 1): the names a new station or stock place starts
// with, which items Opening stock lists and costs, the unit it counts in and the movement a count makes, and who may open the page. Plain
// logic, no browser and no API: it runs in p6-a11y beside the screens, as the other *-logic specs do.

function item(overrides: Partial<Item>): Item {
  return {
    id: 1,
    branch_id: 1,
    kind: "ingredient",
    fulfilment: "to_stock",
    name_en: "Flour",
    name_am: "ዱቄት",
    category_id: null,
    unit_id: 2,
    unit_code: "kg",
    base_unit_code: "g",
    sku: null,
    is_active: true,
    is_new_until: null,
    is_new: false,
    default_batch_qty: null,
    production_station_id: null,
    station_ids: [],
    refundable: true,
    refund_restock: false,
    created_by_user_id: 1,
    created_at: null,
    updated_at: null,
    deleted_at: null,
    ...overrides,
  };
}

const UNITS: Unit[] = [
  { id: 1, code: "g", name_en: "gram", name_am: "ግራም", base_unit_id: null, base_unit_code: null, factor: "1.000000", is_base: true },
  { id: 2, code: "kg", name_en: "kilogram", name_am: "ኪሎ ግራም", base_unit_id: 1, base_unit_code: "g", factor: "1000.000000", is_base: false },
  { id: 3, code: "pcs", name_en: "piece", name_am: "ቁራጭ", base_unit_id: null, base_unit_code: null, factor: "1.000000", is_base: true },
];

function me(permissions: string[]): Me {
  return { permissions, roles: [], work_stations: [] } as unknown as Me;
}

test.describe("setup: new stations and stock places", () => {
  test("every station code has both names, and a code the branch has is not offered again", () => {
    for (const code of STATION_CODES) {
      expect(STATION_NAMES[code].en.length).toBeGreaterThan(0);
      expect(STATION_NAMES[code].am.length).toBeGreaterThan(0);
      expect((en.people.station_codes as Record<string, string>)[code], `people.station_codes.${code} in en`).toBeTruthy();
      expect((am.people.station_codes as Record<string, string>)[code], `people.station_codes.${code} in am`).toBeTruthy();
    }
    expect(freeStationCodes([])).toEqual(["till", "kitchen", "bar", "cake_room", "bakery", "store"]);
    expect(freeStationCodes(["kitchen", "till"])).toEqual(["bar", "cake_room", "bakery", "store"]);
    expect(freeStationCodes([...STATION_CODES])).toEqual([]);
  });

  test("a new place proposes the first kind the branch lacks, with its names and station", () => {
    expect(nextPlaceType([])).toBe("store");
    expect(nextPlaceType(["store", "kitchen"])).toBe("bar");
    expect(nextPlaceType([...PLACE_TYPES])).toBe("store");
    for (const type of PLACE_TYPES) {
      expect(PLACE_DEFAULTS[type].am.length).toBeGreaterThan(0);
      expect(STATION_CODES).toContain(PLACE_DEFAULTS[type].station);
      expect((en.inventory.places.types as Record<string, string>)[type]).toBeTruthy();
      expect((am.inventory.places.types as Record<string, string>)[type]).toBeTruthy();
    }
    expect(PLACE_DEFAULTS.display_case.station).toBe("till");
  });
});

test.describe("setup: opening stock", () => {
  test("lists what holds stock, and costs only what is bought", () => {
    expect(stocked(item({}))).toBe(true);
    expect(stocked(item({ kind: "product", fulfilment: "to_stock" }))).toBe(true);
    expect(stocked(item({ kind: "product", fulfilment: "bought_in" }))).toBe(true);
    expect(stocked(item({ kind: "product", fulfilment: "to_order" }))).toBe(false);
    expect(stocked(item({ is_active: false }))).toBe(false);
    expect(stocked(item({ deleted_at: "2026-12-01T00:00:00+03:00" }))).toBe(false);

    expect(bought(item({}))).toBe(true);
    expect(bought(item({ kind: "product", fulfilment: "bought_in" }))).toBe(true);
    expect(bought(item({ kind: "product", fulfilment: "to_stock" }))).toBe(false);
  });

  test("counts in the base unit the ledger holds", () => {
    expect(baseUnitOf(item({ unit_id: 2 }), UNITS)?.code).toBe("g");
    expect(baseUnitOf(item({ unit_id: 1 }), UNITS)?.code).toBe("g");
    expect(baseUnitOf(item({ unit_id: 3 }), UNITS)?.code).toBe("pcs");
    expect(baseUnitOf(item({ unit_id: 99 }), UNITS)).toBeNull();
  });

  test("writes the difference from what is held, so the same count saved twice writes nothing", () => {
    expect(openingDelta("25000", "0.0000")).toBe("25000");
    expect(openingDelta("12.5", "10.0000")).toBe("2.5");
    expect(openingDelta("8", "10.0000")).toBe("-2");
    expect(openingDelta(" 10 ", "10.0000")).toBeNull();
    expect(openingDelta("10.00", "10.0000")).toBeNull();
    expect(openingDelta("abc", "0")).toBeNull();
    expect(openingDelta("-3", "0")).toBeNull();
    expect(openingDelta("1.23456", "0")).toBeNull();
  });

  test("the page opens for whoever may adjust stock (the admin) only", () => {
    expect(ROUTES["/admin/inventory/opening"]).toEqual({ anyOf: ["inventory.adjust"] });
    expect(canOpen(me(["inventory.adjust", "inventory.view"]), "/admin/inventory/opening")).toBe(true);
    expect(canOpen(me(["inventory.view"]), "/admin/inventory/opening")).toBe(false);
  });
});
