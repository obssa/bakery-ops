import type { StationCode } from "./api/types";

// The names a new station or stock place starts with in the setup forms (Admin > People, New station; Admin > Inventory, New stock place).
// Both languages at once, because the API stores both (rule 9) whatever the admin's screen language is. The station names are the API's own
// StationCode::defaultName (apps/api/app/Shared/Enums/StationCode.php), the places' those of the demo bakery
// (apps/api/database/seeders/Demo/DemoBakery.php LOCATIONS), so a branch set up by hand reads like the one the guide shows. The admin may
// change either name before saving.

export interface TwoNames {
  en: string;
  am: string;
}

/** Every station code the API knows, in the order a bakery usually sets them up: where money is taken first, the store last. */
export const STATION_CODES: readonly StationCode[] = ["till", "kitchen", "bar", "cake_room", "bakery", "store"];

export const STATION_NAMES: Readonly<Record<StationCode, TwoNames>> = {
  till: { en: "Till", am: "ካሻ" },
  kitchen: { en: "Kitchen", am: "ኩሽና" },
  bar: { en: "Bar", am: "ባር" },
  cake_room: { en: "Cake room", am: "የኬክ ክፍል" },
  bakery: { en: "Bakery", am: "ዳቦ ቤት" },
  store: { en: "Store", am: "መጋዘን" },
};

/** The stations that bake: a batch made there may need an overseer's sign-off, which the form proposes. */
export const BAKING_STATIONS: readonly StationCode[] = ["cake_room", "bakery"];

/** The API's location types (LocationType), with the station each is usually worked from and its usual name. */
export type PlaceType = "store" | "kitchen" | "bar" | "cake_room" | "bakery" | "display_case" | "cash_drawer";

export const PLACE_TYPES: readonly PlaceType[] = ["store", "kitchen", "bar", "cake_room", "bakery", "display_case", "cash_drawer"];

export const PLACE_DEFAULTS: Readonly<Record<PlaceType, TwoNames & { station: StationCode }>> = {
  store: { en: "Main store", am: "ዋና መጋዘን", station: "store" },
  kitchen: { en: "Kitchen", am: "ኩሽና", station: "kitchen" },
  bar: { en: "Bar", am: "ባር", station: "bar" },
  cake_room: { en: "Cake room", am: "የኬክ ክፍል", station: "cake_room" },
  bakery: { en: "Bakery", am: "ዳቦ ቤት", station: "bakery" },
  display_case: { en: "Display case", am: "የማሳያ መደርደሪያ", station: "till" },
  cash_drawer: { en: "Cash drawer", am: "የገንዘብ መሳቢያ", station: "till" },
};

/** The station codes still free: one station per code per branch, so a used code is not offered again. */
export function freeStationCodes(used: readonly StationCode[]): StationCode[] {
  return STATION_CODES.filter((code) => !used.includes(code));
}

/** The first place type the branch has no place of yet, else the store (a second store is allowed). */
export function nextPlaceType(used: readonly string[]): PlaceType {
  return PLACE_TYPES.find((type) => !used.includes(type)) ?? "store";
}
