import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { COUNTING_UNITS } from "../../src/lib/useUnitText";

// A unit beside a quantity (lib/useUnitText.ts): an Amharic screen says ፍሬ, not pcs. The words are held to the ones the units table starts
// with, so the two cannot drift apart. Plain logic, no browser and no API: it runs in p6-a11y beside the other *-logic specs.

const MIGRATION = path.join(__dirname, "../../../api/database/migrations/2026_10_19_200100_create_units_table.php");

test.describe("units beside a quantity", () => {
  test("the counting units read in Amharic as the units table names them, and keep their code in English", () => {
    const table = new Map<string, string>();
    for (const row of readFileSync(MIGRATION, "utf8").matchAll(/'(\w+)' => \['[^']+', '([^']+)',/g)) table.set(row[1], row[2]);
    expect(table.size, "the units of the migration").toBeGreaterThanOrEqual(7);

    for (const code of COUNTING_UNITS) {
      expect(am.units[code], `am ${code}`).toBe(table.get(code));
      expect(en.units[code], `en ${code}`).toBe(code);
    }
    expect(Object.keys(am.units).sort()).toEqual([...COUNTING_UNITS].sort());
    // every other unit of the table is a measure, a symbol in both languages
    expect([...table.keys()].filter((code) => !(COUNTING_UNITS as readonly string[]).includes(code)).sort()).toEqual(["L", "g", "kg", "ml"]);
  });
});
