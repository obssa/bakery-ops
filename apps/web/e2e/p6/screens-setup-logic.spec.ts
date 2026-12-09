import { expect, test } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { canOpen, ROUTES } from "../../src/lib/access";
import type { Item, Me, Station, Unit } from "../../src/lib/api/types";
import { madeAtOf, makingStations, stationWrites } from "../../src/lib/itemStations";
import { baseUnitOf, bought, openingDelta, stocked } from "../../src/lib/openingStock";
import { setupNeeded, setupProgress, setupSteps, type SetupSnapshot } from "../../src/lib/setupChecklist";
import { PLACE_DEFAULTS, PLACE_TYPES, STATION_CODES, STATION_NAMES, freeStationCodes, nextPlaceType } from "../../src/lib/setupDefaults";

// The first-time setup (ADR 0034, plan "In-app help and the setup checklist"). PR 1, the screens: the names a new station or stock place
// starts with, which items Opening stock lists and costs, the unit it counts in and the movement a count makes, and who may open the page.
// PR 2, the checklist (lib/setupChecklist.ts): when each step is done, to do or unknown, and when the card shows. Plain logic, no browser
// and no API: it runs in p6-a11y beside the screens, as the other *-logic specs do.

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

/** A branch with everything set up, as the demo bakery is; each test takes one thing away. */
function setUp(): SetupSnapshot {
  return {
    stations: [
      { id: 1, code: "till", name: "Till", tracks_shifts: true },
      { id: 2, code: "kitchen", name: "Kitchen", tracks_shifts: true },
      { id: 3, code: "store", name: "Store", tracks_shifts: false },
    ],
    places: [{ station_id: 1 }, { station_id: 2 }, { station_id: 3 }],
    categories: [{ kind: "product" }, { kind: "ingredient" }],
    items: [
      { kind: "ingredient", is_active: true, deleted_at: null },
      { kind: "product", is_active: true, deleted_at: null },
    ],
    menuItems: 4,
    anyMovement: true,
    channels: [{ is_enabled: true }, { is_enabled: false }],
    receipt: { phone: null, tin: "0012345678", address_en: null, address_am: null },
    tables: [{ is_active: true }],
    people: [
      { name: "Admin", roles: ["admin"], is_active: true, has_short_code: false, stations: [] },
      { name: "Chef", roles: ["chef"], is_active: true, has_short_code: false, stations: [{}] },
      { name: "Waiter", roles: ["waiter"], is_active: true, has_short_code: true, stations: [] },
      { name: "Pad 1", roles: ["waiter"], is_active: true, has_short_code: false, stations: [] },
    ],
    devices: [{ revoked_at: null }],
    templates: [{ is_active: true, station_ids: [1, 2] }],
  };
}

function stateOf(snapshot: SetupSnapshot, id: string): string | undefined {
  return setupSteps(snapshot).find((step) => step.id === id)?.state;
}

test.describe("setup: the checklist", () => {
  test("a branch that is set up has every step done and shows no card", () => {
    const steps = setupSteps(setUp());
    expect(steps.map((step) => [step.id, step.state])).toEqual(steps.map((step) => [step.id, "done"]));
    expect(setupProgress(steps)).toEqual({ done: 13, total: 13 });
    expect(setupNeeded(steps)).toBe(false);
  });

  test("a new branch starts with nothing done but the payment methods its creation brings", () => {
    const fresh: SetupSnapshot = {
      ...setUp(),
      stations: [],
      places: [],
      categories: [],
      items: [],
      menuItems: 0,
      anyMovement: false,
      receipt: { phone: null, tin: null, address_en: null, address_am: " " },
      tables: [],
      people: [{ name: "Admin", roles: ["admin"], is_active: true, has_short_code: false, stations: [] }],
      devices: [],
      templates: [],
    };
    const steps = setupSteps(fresh);
    expect(steps.filter((step) => step.state === "done").map((step) => step.id)).toEqual(["channels", "tables"]);
    expect(setupNeeded(steps)).toBe(true);
    // every step links to a page the admin can open
    for (const step of steps) expect(ROUTES[step.href], step.href).toBeDefined();
  });

  test("names what is missing: stations without a place or a template, people without stations, waiters without any code", () => {
    const s = setUp();
    const steps = setupSteps({
      ...s,
      places: [{ station_id: 1 }],
      templates: [{ is_active: true, station_ids: [1] }, { is_active: false, station_ids: [2] }],
      people: [...s.people!.filter((p) => p.name !== "Waiter" && p.name !== "Chef"), { name: "Baker", roles: ["bread_baker"], is_active: true, has_short_code: false, stations: [] }],
    });
    const of = (id: string) => steps.find((step) => step.id === id)!;
    expect(of("places")).toMatchObject({ state: "todo", missing: ["Kitchen", "Store"] });
    // the store runs no shifts: only the kitchen lacks a template (the switched-off one does not count)
    expect(of("shifts")).toMatchObject({ state: "todo", missing: ["Kitchen"] });
    // the pad's own account is listed only because no waiter has a code at all
    expect(of("assignments")).toMatchObject({ state: "todo", missing: ["Baker", "Pad 1"] });
  });

  test("the till alone is not a bakery, and a store alone is not a place to make anything", () => {
    expect(stateOf({ ...setUp(), stations: [{ id: 1, code: "till", name: "Till", tracks_shifts: true }] }, "stations")).toBe("todo");
    expect(stateOf({ ...setUp(), stations: [{ id: 3, code: "store", name: "Store", tracks_shifts: false }] }, "stations")).toBe("todo");
  });

  test("tables are needed only where waiters serve; the receipt needs one detail of the shop", () => {
    const noWaiters = { ...setUp(), tables: [], people: setUp().people!.filter((p) => !p.roles.includes("waiter")) };
    expect(stateOf(noWaiters, "tables")).toBe("done");
    expect(stateOf({ ...setUp(), tables: [{ is_active: false }] }, "tables")).toBe("todo");
    expect(stateOf({ ...setUp(), receipt: { phone: null, tin: null, address_en: null, address_am: null } }, "receipt")).toBe("todo");
    expect(stateOf({ ...setUp(), receipt: { phone: "+251 11 000 0000", tin: null, address_en: null, address_am: null } }, "receipt")).toBe("done");
  });

  test("a source that cannot be read leaves its steps unknown, and unknown alone does not keep the card", () => {
    const steps = setupSteps({ ...setUp(), menuItems: null, devices: null });
    expect(steps.find((step) => step.id === "products")?.state).toBe("unknown");
    expect(steps.find((step) => step.id === "devices")?.state).toBe("unknown");
    expect(setupNeeded(steps)).toBe(false);
    expect(setupProgress(steps)).toEqual({ done: 11, total: 13 });
  });
});

test.describe("setup: where a product is made", () => {
  const station = (id: number, code: Station["code"]) => ({ id, code, name_en: code, name_am: code }) as Station;
  const branch = [station(1, "till"), station(2, "kitchen"), station(3, "bar"), station(4, "bakery"), station(5, "store")];

  test("only the stations that make things are offered, and a product shows the first it goes to", () => {
    expect(makingStations(branch).map((s) => s.code)).toEqual(["kitchen", "bar", "bakery"]);
    expect(madeAtOf([3, 2], branch)).toBe(2);
    expect(madeAtOf([], branch)).toBeNull();
  });

  test("a save writes only what changed about stations", () => {
    const toOrder = { fulfilment: "to_order" as const, station_ids: [2], production_station_id: null };
    // nothing changed: nothing written
    expect(stationWrites(toOrder, { fulfilment: "to_order", madeAt: 2, bakedAt: null })).toEqual({ stations: null });
    // made at the bar now: the bar becomes its only station
    expect(stationWrites(toOrder, { fulfilment: "to_order", madeAt: 3, bakedAt: null })).toEqual({ stations: [3] });
    // made in batches now: back to the display case, baked at the bakery
    expect(stationWrites(toOrder, { fulfilment: "to_stock", madeAt: 2, bakedAt: 4 })).toEqual({ stations: [], production: 4 });
    // bought in now: back to the display case, the production station left as it is
    expect(stationWrites(toOrder, { fulfilment: "bought_in", madeAt: 2, bakedAt: null })).toEqual({ stations: [] });
    // a made-to-order product's production station is not cleared by a save that does not show it
    expect(stationWrites({ ...toOrder, production_station_id: 4 }, { fulfilment: "to_order", madeAt: 2, bakedAt: 4 })).toEqual({ stations: null });
    // no station chosen for a made-to-order product: whatever it had stays
    expect(stationWrites(toOrder, { fulfilment: "to_order", madeAt: null, bakedAt: null })).toEqual({ stations: null });
  });

  test("the products step waits for every made product to have its station, and names those without", () => {
    const s = setUp();
    const product = (name: string, more: object) => ({ kind: "product" as const, is_active: true, deleted_at: null, name, ...more });
    const steps = setupSteps({
      ...s,
      items: [
        ...s.items!,
        product("Latte", { fulfilment: "to_order", station_ids: [2], production_station_id: null }),
        product("Sandwich", { fulfilment: "to_order", station_ids: [], production_station_id: null }),
        product("Bread", { fulfilment: "to_stock", station_ids: [], production_station_id: null }),
        product("Water", { fulfilment: "bought_in", station_ids: [], production_station_id: null }),
        product("Old cake", { fulfilment: "to_stock", station_ids: [], production_station_id: null, is_active: false }),
      ],
    });
    expect(steps.find((step) => step.id === "products")).toMatchObject({ state: "todo", missing: ["Sandwich", "Bread"] });
  });
});
