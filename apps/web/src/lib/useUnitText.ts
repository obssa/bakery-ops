import { useTranslations } from "next-intl";
import { useCallback } from "react";

// How a unit reads beside a quantity. The API sends the unit's code (units.code: g, kg, ml, L, pcs, slice, tray). The measures are symbols
// and read the same in both languages; the counting units are words, so an Amharic screen says ፍሬ, not pcs. The words are the ones the units
// table holds (units.name_am; screens-units-logic.spec.ts holds the two together). A unit the bakery made itself keeps its code.

export const COUNTING_UNITS = ["pcs", "slice", "tray"] as const;
type CountingUnit = (typeof COUNTING_UNITS)[number];

function isCounting(code: string): code is CountingUnit {
  return (COUNTING_UNITS as readonly string[]).includes(code);
}

export function useUnitText(): (code: string) => string {
  const t = useTranslations("units");
  return useCallback((code: string) => (isCounting(code) ? t(code) : code), [t]);
}
