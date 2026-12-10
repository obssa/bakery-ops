import type { StationCode } from "./api/types";

// "Set up your bakery" (ADR 0034): the admin's checklist on Today for a branch that is not set up yet. Every step is read from the branch's
// own data, so nothing is stored and nothing can be forgotten: a step is done when what it asks for exists, and a branch that is set up shows
// no checklist at all. A source the admin cannot read, or that failed, leaves its steps unknown: they are listed, never ticked, never hidden.
// The order is the order of the setup guide (help/setup), which is the order the data depends on.

export type SetupStepId =
  | "stations"
  | "places"
  | "categories"
  | "ingredients"
  | "products"
  | "opening"
  | "channels"
  | "receipt"
  | "tables"
  | "people"
  | "assignments"
  | "devices"
  | "shifts";

export type SetupState = "done" | "todo" | "unknown";

export interface SetupStep {
  id: SetupStepId;
  state: SetupState;
  /** where the step is done (a path of lib/access.ts ROUTES) */
  href: string;
  /** what is still missing, by name (stations without a place, people without a code), for the step's line */
  missing: string[];
}

/** What the checklist reads; null for a source that could not be read (no permission, or the read failed). */
export interface SetupSnapshot {
  stations: { id: number; code: StationCode; name: string; tracks_shifts: boolean }[] | null;
  places: { station_id: number | null }[] | null;
  categories: { kind: "ingredient" | "product" }[] | null;
  items:
    | {
        kind: "ingredient" | "product";
        is_active: boolean;
        deleted_at: string | null;
        /** where a product is made (lib/itemStations.ts): a product made to order needs the station its lines go to, one made in
         *  batches the station that bakes it; left out (an older reader), the product is taken as placed */
        name?: string;
        fulfilment?: "to_order" | "to_stock" | "bought_in";
        station_ids?: number[];
        production_station_id?: number | null;
      }[]
    | null;
  /** how many products the menu sells (a price and a station); null when the menu could not be read */
  menuItems: number | null;
  /** whether the ledger holds any movement */
  anyMovement: boolean | null;
  channels: { is_enabled: boolean }[] | null;
  receipt: { phone: string | null; tin: string | null; address_en: string | null; address_am: string | null } | null;
  tables: { is_active: boolean }[] | null;
  people: { name: string; roles: string[]; is_active: boolean; has_short_code: boolean; stations: unknown[] }[] | null;
  devices: { revoked_at: string | null }[] | null;
  templates: { is_active: boolean; station_ids: number[] }[] | null;
}

/** The stations a sale or a batch is made at: a branch needs the till and at least one of these. */
const MAKING: readonly StationCode[] = ["kitchen", "bar", "cake_room", "bakery"];

/** The roles whose screen is bound to the stations they work at (the displays, the production board). */
const STATION_ROLES = ["chef", "barista", "cake_baker", "bread_baker"];

function step(id: SetupStepId, href: string, done: boolean | null, missing: string[] = []): SetupStep {
  return { id, href, state: done === null ? "unknown" : done ? "done" : "todo", missing: done ? [] : missing };
}

function filled(value: string | null): boolean {
  return value !== null && value.trim() !== "";
}

export function setupSteps(s: SetupSnapshot): SetupStep[] {
  const stations = s.stations;
  const live = s.items?.filter((item) => item.is_active && item.deleted_at === null) ?? null;
  // products made somewhere with no station to make them: a made-to-order line would reach no screen, a batch no production board
  const unstationed =
    live?.filter(
      (item) =>
        item.kind === "product" &&
        ((item.fulfilment === "to_order" && item.station_ids !== undefined && item.station_ids.length === 0) ||
          (item.fulfilment === "to_stock" && item.production_station_id === null)),
    ) ?? null;
  const staff = s.people?.filter((person) => person.is_active && !person.roles.includes("admin")) ?? null;

  const unplaced = stations && s.places ? stations.filter((station) => !s.places!.some((place) => place.station_id === station.id)) : null;
  const served = new Set((s.templates ?? []).filter((template) => template.is_active).flatMap((template) => template.station_ids));
  const unscheduled = stations && s.templates ? stations.filter((station) => station.tracks_shifts && !served.has(station.id)) : null;
  // the people bound to a station who have none; and, when no waiter has a pad code yet, the waiters (a shared pad's own account is a
  // waiter too and never has a code, so one coded waiter is enough to show the codes are being given)
  const waiterList = staff?.filter((person) => person.roles.includes("waiter")) ?? null;
  const uncoded = waiterList && !waiterList.some((person) => person.has_short_code) ? waiterList : [];
  const unassigned = staff === null ? null : [...staff.filter((person) => person.roles.some((role) => STATION_ROLES.includes(role)) && person.stations.length === 0), ...uncoded];
  const waiters = waiterList === null ? null : waiterList.length > 0;

  return [
    step("stations", "/admin/people", stations && stations.some((x) => x.code === "till") && stations.some((x) => MAKING.includes(x.code))),
    step("places", "/admin/inventory", stations && unplaced ? stations.length > 0 && unplaced.length === 0 : null, (unplaced ?? []).map((x) => x.name)),
    step("categories", "/admin/catalog/new", s.categories && s.categories.some((c) => c.kind === "product")),
    step("ingredients", "/admin/catalog", live && live.some((item) => item.kind === "ingredient")),
    step(
      "products",
      "/admin/catalog",
      s.menuItems !== null && unstationed !== null ? s.menuItems > 0 && unstationed.length === 0 : null,
      (unstationed ?? []).map((item) => item.name ?? ""),
    ),
    step("opening", "/admin/inventory/opening", s.anyMovement),
    step("channels", "/admin/payments/channels", s.channels && s.channels.some((c) => c.is_enabled)),
    step("receipt", "/admin/payments/receipts", s.receipt && [s.receipt.phone, s.receipt.tin, s.receipt.address_en, s.receipt.address_am].some(filled)),
    step("tables", "/admin/tables", s.tables === null || waiters === null ? null : !waiters || s.tables.some((table) => table.is_active)),
    step("people", "/admin/people", staff && staff.length > 0),
    step("assignments", "/admin/people", staff && unassigned ? staff.length > 0 && unassigned.length === 0 : null, (unassigned ?? []).map((p) => p.name)),
    step("devices", "/admin/people/devices", s.devices && s.devices.some((device) => device.revoked_at === null)),
    step("shifts", "/admin/shifts/templates", stations && unscheduled ? stations.length > 0 && unscheduled.length === 0 : null, (unscheduled ?? []).map((x) => x.name)),
  ];
}

/** Where the setup guide (help/setup) explains each step: its `<section>-<step>` anchor, checked against the guide by screens-help-logic. */
export const SETUP_GUIDE_ANCHORS: Readonly<Record<SetupStepId, string>> = {
  stations: "stations-add",
  places: "places-add",
  categories: "catalog-categories",
  ingredients: "catalog-ingredient",
  products: "catalog-product",
  opening: "opening-count",
  channels: "payments-channels",
  receipt: "payments-receipt",
  tables: "tables-several",
  people: "people-add",
  assignments: "people-manage",
  devices: "devices-enrol",
  shifts: "shifts-templates",
};

/** How many steps are done, of how many. */
export function setupProgress(steps: readonly SetupStep[]): { done: number; total: number } {
  return { done: steps.filter((x) => x.state === "done").length, total: steps.length };
}

/**
 * The checklist is shown while a step is still to do. A step that could not be read does not keep it on screen by itself (a source the admin
 * cannot read on this computer, the menu on a computer that is not an enrolled device, would otherwise show it forever); it is listed as
 * "check" while the list is shown.
 */
export function setupNeeded(steps: readonly SetupStep[]): boolean {
  return steps.some((x) => x.state === "todo");
}
