import type { Fulfilment, Station } from "./api/types";

// Where a product is made (ADR 0034, the setup's gaps): the API routes an order line to the first station the item is assigned to
// (Routing::stationFor, PUT /items/{item}/stations), and a product made in batches is baked at its production station
// (items.production_station_id, which the planner and "New batch" need). A product with no assigned station is sold from the display case
// with no station step, which is right for one made in batches or bought in, and wrong for one made to order: its lines would never reach
// the kitchen or the bar. So the item's forms ask "Made at" for a product made to order and "Baked at" for one made in batches.

/** The stations that make things: not the till (it sells) nor the store (it keeps). */
export function makingStations(stations: readonly Station[]): Station[] {
  return stations.filter((station) => station.code !== "till" && station.code !== "store");
}

/** The station a product is made at, as its form shows it: the first it routes to (the one its lines go to). */
export function madeAtOf(stationIds: readonly number[], stations: readonly Station[]): number | null {
  const ordered = stations.filter((station) => stationIds.includes(station.id));
  return ordered[0]?.id ?? stationIds[0] ?? null;
}

export interface StationsBefore {
  fulfilment: Fulfilment;
  station_ids: readonly number[];
  production_station_id: number | null;
}

export interface StationsAfter {
  fulfilment: Fulfilment;
  madeAt: number | null;
  bakedAt: number | null;
}

export interface StationWrites {
  /** the item's complete routing list for PUT /items/{item}/stations, or null to leave it */
  stations: number[] | null;
  /** the production station for PATCH /items/{item}, or undefined to leave it */
  production?: number | null;
}

/**
 * What a save writes about stations, and nothing it does not need to: made to order, the chosen station becomes the only one its lines go
 * to; a product that stops being made to order goes back to the display case (no station); made in batches, the chosen bakery is its
 * production station. A value the form does not show is left as it is.
 */
export function stationWrites(before: StationsBefore, after: StationsAfter): StationWrites {
  let want: number[] = [...before.station_ids];
  if (after.fulfilment === "to_order") {
    if (after.madeAt !== null) want = [after.madeAt];
  } else if (before.fulfilment === "to_order") {
    want = [];
  }
  const out: StationWrites = { stations: stationsDiffer(before.station_ids, want) ? want : null };
  if (after.fulfilment === "to_stock" && after.bakedAt !== before.production_station_id) out.production = after.bakedAt;
  return out;
}

/** Whether two station lists differ (order does not matter). */
export function stationsDiffer(before: readonly number[], after: readonly number[]): boolean {
  const a = [...before].sort((x, y) => x - y);
  const b = [...after].sort((x, y) => x - y);
  return a.length !== b.length || a.some((id, i) => id !== b[i]);
}
