import { expect, test, type Locator, type Page } from "@playwright/test";
import type { StationCode } from "../../src/lib/api/types";
import { PLACE_DEFAULTS, STATION_NAMES, type PlaceType } from "../../src/lib/setupDefaults";
import { openAccountMenu } from "../support/admin";
import { uuid, type Api } from "../support/api";
import { live, run } from "../support/env";
import { loginOnce, unitLookup } from "../support/fixture";
import { field, fmt, GUIDE_LOCALES, msg, pattern, shoot, type GuideLocale } from "../support/guide";
import { openAs } from "../support/pad";

// The pictures of the in-app Help's "First-time setup" guide (ADR 0034, decision 4): each step of the guide shows the real screen, in
// English and in Amharic, at 1180 x 820, with numbered markers over the controls its text names. CI makes them here, uploads them with the
// "screens" artifact (test-results/screens/guide/<locale>/setup/<id>.png), and the owner reviews them and commits them; the pipeline never
// commits.
//
// The flow sets up a brand-new, empty branch ("Guide Bakery", made by e2e.yml with GUIDE_ADMIN_*; a new branch holds only its payment
// methods and variance reasons) from scratch, in the guide's order. Each picture is the screen with its form filled in with example values;
// what later screens need is then written through the API those screens call, so a picture never depends on another screen's save. At the
// end the setup checklist must read 13 of 13 steps done, so the flow doubles as the proof that a new bakery can be set up from the screens'
// endpoints alone. Only role-like names and made-up numbers are used (the repository is public).

const GUIDE = "setup";
const TABLET = { width: 1180, height: 820 };

const BRAND = { en: "Sunrise Bakery", am: "ሰንራይዝ ዳቦ ቤት" };

/** The stations the guide's bakery has, in the order the New station form proposes them. */
const STATIONS: readonly { code: StationCode; tracks_shifts: boolean; requires_overseer: boolean }[] = [
  { code: "till", tracks_shifts: true, requires_overseer: false },
  { code: "kitchen", tracks_shifts: true, requires_overseer: false },
  { code: "bar", tracks_shifts: true, requires_overseer: false },
  { code: "bakery", tracks_shifts: true, requires_overseer: true },
  { code: "store", tracks_shifts: false, requires_overseer: false },
];

/** One stock place for each station: the store's, the making stations' own, and the till's display case and cash drawer. */
const PLACES: readonly PlaceType[] = ["store", "kitchen", "bar", "bakery", "display_case", "cash_drawer"];

const CATEGORIES = {
  hot: { kind: "product", name_en: "Hot drinks", name_am: "ትኩስ መጠጦች" },
  bread: { kind: "product", name_en: "Bread", name_am: "ዳቦ" },
  dry: { kind: "ingredient", name_en: "Dry goods", name_am: "ደረቅ ዕቃዎች" },
  dairy: { kind: "ingredient", name_en: "Dairy", name_am: "የወተት ተዋጽኦ" },
} as const;
type CategoryKey = keyof typeof CATEGORIES;

const INGREDIENTS = {
  flour: { name_en: "Flour", name_am: "ዱቄት", unit: "kg", category: "dry" },
  milk: { name_en: "Milk", name_am: "ወተት", unit: "L", category: "dairy" },
  coffee: { name_en: "Coffee beans", name_am: "የቡና ፍሬ", unit: "kg", category: "dry" },
  sugar: { name_en: "Sugar", name_am: "ስኳር", unit: "kg", category: "dry" },
} as const;
type IngredientKey = keyof typeof INGREDIENTS;

const LATTE = { name_en: "Latte", name_am: "ላቴ", price: "120" };

/** The staff, one per role, under made-up numbers of this branch (a fresh branch on every CI run, found by phone on a second pass). */
const STAFF = [
  { key: "cashier", role: "cashier", name: "Cashier One", name_am: "ገንዘብ ተቀባይ አንድ", phone: "+251911000101", locale: "am" },
  { key: "waiter", role: "waiter", name: "Waiter One", name_am: "አስተናጋጅ አንድ", phone: "+251911000102", locale: "am" },
  { key: "chef", role: "chef", name: "Chef One", name_am: "ሼፍ አንድ", phone: "+251911000103", locale: "am" },
  { key: "barista", role: "barista", name: "Barista One", name_am: "ባሪስታ አንድ", phone: "+251911000104", locale: "am" },
  { key: "baker", role: "bread_baker", name: "Baker One", name_am: "ዳቦ ጋጋሪ አንድ", phone: "+251911000105", locale: "am" },
  { key: "manager", role: "manager", name: "Manager One", name_am: "ሥራ አስኪያጅ አንድ", phone: "+251911000106", locale: "en" },
] as const;
type StaffKey = (typeof STAFF)[number]["key"];

interface StationRow {
  id: number;
  code: StationCode;
  name_en: string;
  name_am: string;
}
interface PlaceRow {
  id: number;
  type: string;
  station_id: number | null;
  name_en: string;
  name_am: string;
}
interface NamedRow {
  id: number;
  kind?: string;
  name_en: string;
  name_am: string;
}
interface UserRow {
  id: number;
  name: string;
  phone: string;
  has_short_code: boolean;
}

/** The name a screen shows of a bilingual row, in the page's language. */
function named(locale: GuideLocale, row: { name_en: string; name_am: string }): string {
  return locale === "am" ? row.name_am : row.name_en;
}

function found<T>(rows: readonly T[], test: (row: T) => boolean, what: string): T {
  const row = rows.find(test);
  if (!row) throw new Error(`${what} is missing from the guide branch`);
  return row;
}

async function list<T>(admin: Api, path: string, query: Record<string, string | number> = {}): Promise<T[]> {
  return (await admin.get<{ data: T[] }>(path, query)).data;
}

test.describe("guide pictures: the first-time setup", () => {
  test.describe.configure({ retries: 0 });
  test.skip(live, "CI only: the flow sets up the fresh Guide Bakery branch that e2e.yml creates");

  test("a brand-new branch is set up from scratch, step by step, and its checklist reaches 13 of 13", async ({ page, browser }) => {
    test.setTimeout(600_000);
    const phone = process.env.GUIDE_ADMIN_PHONE ?? "";
    const password = process.env.GUIDE_ADMIN_PASSWORD ?? "";
    test.skip(!phone || !password, "GUIDE_ADMIN_PHONE / GUIDE_ADMIN_PASSWORD are set by e2e.yml for phase 6 only");

    // the office computer the admin sets up from: enrolled in the guide branch, since CI answers the station routes (the menu, the payment
    // methods, the receipt settings, a transfer) only on an enrolled device of the branch
    const { api } = await loginOnce(phone, password);
    const office = `guide-${run}-office-${uuid().slice(0, 8)}`;
    await api.onDevice(office).post("/devices", { name: "Office computer", fingerprint: office, kind: "tablet", client_uuid: uuid() });
    const admin = api.onDevice(office);
    const unit = await unitLookup(admin);
    await page.setViewportSize(TABLET);
    // a control that is not there fails in 30 seconds, not at the end of the whole run's 10 minutes
    page.setDefaultTimeout(30_000);

    const open = (locale: GuideLocale, route: string) => openAs(page, admin, `${locale}${route}`, { device: office });
    const shot = (locale: GuideLocale, name: string, targets: Locator[], on: Page = page) => shoot(on, locale, GUIDE, name, targets);

    // --- before you start: the checklist on Today -------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/");
      const card = page.getByRole("region", { name: msg(locale, "setup.title"), exact: true });
      await shot(locale, "before-checklist", [card.getByText(pattern(locale, "setup.progress")), card.getByRole("link", { name: msg(locale, "setup.steps.stations.action") }).first()]);
    }

    // --- signing in ------------------------------------------------------------------------------------------------------------------
    const guest = await browser.newContext({ viewport: TABLET });
    guest.setDefaultTimeout(30_000);
    try {
      const signedOut = await guest.newPage();
      for (const locale of GUIDE_LOCALES) {
        await signedOut.goto(`${locale}/login/`);
        const phoneField = signedOut.getByLabel(msg(locale, "login.phone"));
        await phoneField.fill("0911000000");
        const passwordField = signedOut.getByLabel(field(locale, "login.password"));
        await passwordField.fill("example-password");
        await shot(
          locale,
          "sign-in-login",
          [phoneField, passwordField, signedOut.getByRole("button", { name: msg(locale, "login.submit"), exact: true }), signedOut.getByRole("navigation", { name: msg(locale, "common.language") })],
          signedOut,
        );
      }
    } finally {
      await guest.close();
    }

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/");
      await openAccountMenu(page, locale);
      const menu = page.getByRole("group", { name: msg(locale, "admin.account_menu") });
      const other = locale === "en" ? "am" : "en";
      await shot(locale, "sign-in-menu", [menu.getByRole("link", { name: msg(locale, `locale.${other}`) }), menu.getByLabel(msg(locale, "dates.label"))]);
      await page.keyboard.press("Escape");
    }

    // --- the bakery's name and clock -----------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/system/");
      // the setup checklist loads on its own above the brand and pushes it down: framed once it is there
      await expect(page.getByRole("heading", { name: msg(locale, "setup.title"), exact: true })).toBeVisible({ timeout: 30_000 });
      const brand = page.getByTestId("system-brand");
      const nameEn = brand.getByLabel(msg(locale, "system.brand.name_en"));
      const nameAm = brand.getByLabel(msg(locale, "system.brand.name_am"));
      await nameEn.fill(BRAND.en);
      await nameAm.fill(BRAND.am);
      await shot(locale, "brand-name", [
        nameEn,
        nameAm,
        brand.getByRole("button", { name: msg(locale, "system.brand.save_name") }),
        brand.locator("label").filter({ hasText: msg(locale, "system.brand.upload_logo") }),
      ]);
      const clock = page.getByTestId("system-clock");
      // the health panel below the clock loads on its own; the picture waits for it, not for its grey placeholders
      await expect(page.getByText(msg(locale, "system.loading"), { exact: true })).toHaveCount(0, { timeout: 30_000 });
      await shot(locale, "brand-clock", [clock.getByRole("group", { name: msg(locale, "system.clock.also_label") }), clock.locator("figure")]);
    }
    await admin.put("/brand", { name_en: BRAND.en, name_am: BRAND.am });

    // --- stations ----------------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      const card = page.getByRole("region", { name: msg(locale, "people.new_station"), exact: true });
      const kind = card.getByLabel(msg(locale, "people.field_station_kind"));
      await kind.selectOption("kitchen");
      const nameEn = card.getByLabel(msg(locale, "people.field_name_en"));
      await expect(nameEn).toHaveValue(STATION_NAMES.kitchen.en);
      await shot(locale, "stations-add", [
        kind,
        nameEn,
        card.getByRole("checkbox", { name: msg(locale, "people.tracks_shifts") }),
        card.getByRole("button", { name: msg(locale, "people.add_station") }),
      ]);
    }
    const madeStations = await list<StationRow>(admin, "/stations");
    for (const [index, station] of STATIONS.entries()) {
      if (madeStations.some((s) => s.code === station.code)) continue;
      await admin.post("/stations", { code: station.code, name_en: STATION_NAMES[station.code].en, name_am: STATION_NAMES[station.code].am, requires_overseer: station.requires_overseer, tracks_shifts: station.tracks_shifts, sort: index + 1 });
    }
    const stations = await list<StationRow>(admin, "/stations");
    const station = (code: StationCode) => found(stations, (s) => s.code === code, `the ${code} station`);

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      await shot(locale, "stations-table", [
        page.getByRole("checkbox", { name: fmt(locale, "people.require_overseer", { name: named(locale, station("bakery")) }), exact: true }),
        page.getByRole("button", { name: fmt(locale, "people.edit_station_named", { name: named(locale, station("kitchen")) }), exact: true }),
      ]);
    }

    // --- stock places --------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/inventory/");
      await page.getByRole("button", { name: msg(locale, "inventory.places.new"), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: msg(locale, "inventory.places.new") });
      const type = dialog.getByLabel(msg(locale, "inventory.places.type"));
      await type.selectOption("store");
      const worked = dialog.getByLabel(msg(locale, "inventory.places.station"));
      await expect(worked).toHaveValue(String(station("store").id));
      await shot(locale, "places-add", [type, worked, dialog.getByLabel(msg(locale, "inventory.places.name_en")), dialog.getByRole("button", { name: msg(locale, "inventory.places.add") })]);
    }
    const madePlaces = await list<PlaceRow>(admin, "/locations");
    for (const type of PLACES) {
      const defaults = PLACE_DEFAULTS[type];
      const at = station(defaults.station).id;
      if (madePlaces.some((p) => p.type === type && p.station_id === at)) continue;
      await admin.post("/locations", { name_en: defaults.en, name_am: defaults.am, type, station_id: at });
    }
    const places = await list<PlaceRow>(admin, "/locations");
    const place = (type: PlaceType) => found(places, (p) => p.type === type, `the ${type} place`);

    // --- the catalog ---------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/catalog/");
      await page.getByRole("button", { name: msg(locale, "catalog.categories"), exact: true }).click();
      const drawer = page.getByRole("dialog", { name: msg(locale, "catalog.categories") });
      const kind = drawer.getByLabel(msg(locale, "catalog.field_kind"));
      await kind.selectOption("product");
      const nameEn = drawer.getByLabel(msg(locale, "catalog.field_name_en"));
      await nameEn.fill(CATEGORIES.hot.name_en);
      await drawer.getByLabel(msg(locale, "catalog.field_name_am")).fill(CATEGORIES.hot.name_am);
      await shot(locale, "catalog-categories", [kind, nameEn, drawer.getByRole("button", { name: msg(locale, "catalog.add_category") })]);
    }
    const madeCategories = await list<NamedRow>(admin, "/categories");
    for (const category of Object.values(CATEGORIES)) {
      if (madeCategories.some((c) => c.kind === category.kind && c.name_en === category.name_en)) continue;
      await admin.post("/categories", { ...category });
    }
    const categories = await list<NamedRow>(admin, "/categories");
    const category = (key: CategoryKey) => found(categories, (c) => c.kind === CATEGORIES[key].kind && c.name_en === CATEGORIES[key].name_en, `the ${key} category`);

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/catalog/new/?kind=ingredient");
      const form = page.getByRole("form", { name: msg(locale, "catalog.new.title_ingredient") });
      const nameEn = form.getByLabel(msg(locale, "catalog.field_name_en"));
      await nameEn.fill(INGREDIENTS.flour.name_en);
      await form.getByLabel(msg(locale, "catalog.field_name_am")).fill(INGREDIENTS.flour.name_am);
      await form.getByLabel(msg(locale, "catalog.field_category")).selectOption(String(category("dry").id));
      const unitField = form.getByLabel(field(locale, "catalog.field_unit"));
      await unitField.selectOption(String(unit("kg")));
      await shot(locale, "catalog-ingredient", [nameEn, unitField, form.getByRole("button", { name: msg(locale, "catalog.new.create_ingredient") })]);
    }
    const madeIngredients = await list<NamedRow>(admin, "/items", { kind: "ingredient" });
    for (const ingredient of Object.values(INGREDIENTS)) {
      if (madeIngredients.some((i) => i.name_en === ingredient.name_en)) continue;
      await admin.post("/items", { kind: "ingredient", name_en: ingredient.name_en, name_am: ingredient.name_am, unit_id: unit(ingredient.unit), category_id: category(ingredient.category).id });
    }
    const ingredientRows = await list<NamedRow>(admin, "/items", { kind: "ingredient" });
    const ingredient = (key: IngredientKey) => found(ingredientRows, (i) => i.name_en === INGREDIENTS[key].name_en, `the ingredient ${key}`);

    /** The new product page with the latte's basics, and with `recipe` also where it is made, its two recipe lines and its price. */
    async function latteForm(locale: GuideLocale, recipe: boolean) {
      await open(locale, "/admin/catalog/new/?kind=product");
      const form = page.getByRole("form", { name: msg(locale, "catalog.new.title_product") });
      const nameEn = form.getByLabel(msg(locale, "catalog.field_name_en"));
      await nameEn.fill(LATTE.name_en);
      await form.getByLabel(msg(locale, "catalog.field_name_am")).fill(LATTE.name_am);
      const categoryField = form.getByLabel(msg(locale, "catalog.field_category"));
      await categoryField.selectOption(String(category("hot").id));
      await form.getByLabel(field(locale, "catalog.field_unit")).selectOption(String(unit("pcs")));
      await form.getByRole("radio", { name: msg(locale, "catalog.fulfilment_to_order") }).check();
      const made = { form, nameEn, categoryField, madeAt: form.getByLabel(msg(locale, "catalog.field_made_at")), firstLine: form.getByLabel(fmt(locale, "recipe.field_ingredient", { n: 1 })) };
      if (!recipe) return made;
      await made.madeAt.selectOption(String(station("bar").id));
      await made.firstLine.selectOption(String(ingredient("milk").id));
      await form.getByLabel(fmt(locale, "recipe.field_qty", { n: 1 })).fill("0.25");
      await form.getByRole("button", { name: msg(locale, "recipe.add_line") }).click();
      await form.getByLabel(fmt(locale, "recipe.field_ingredient", { n: 2 })).selectOption(String(ingredient("coffee").id));
      await form.getByLabel(fmt(locale, "recipe.field_qty", { n: 2 })).fill("0.018");
      await form.getByRole("textbox", { name: msg(locale, "catalog.new.price_label") }).fill(LATTE.price);
      return made;
    }

    for (const locale of GUIDE_LOCALES) {
      const { form, nameEn, categoryField } = await latteForm(locale, false);
      await shot(locale, "catalog-product", [
        form.getByRole("radiogroup", { name: msg(locale, "catalog.field_kind"), exact: true }),
        nameEn,
        categoryField,
        form.getByRole("radiogroup", { name: msg(locale, "catalog.field_fulfilment"), exact: true }),
      ]);
    }
    for (const locale of GUIDE_LOCALES) {
      const { form, madeAt, firstLine } = await latteForm(locale, true);
      // the first line's row: the ingredient's cell and the row that holds it (RecipeLinesEditor)
      const firstRow = firstLine.locator("xpath=../..");
      await madeAt.evaluate((element) => element.scrollIntoView({ block: "start" }));
      await shot(locale, "catalog-recipe", [madeAt, firstRow, form.getByRole("textbox", { name: msg(locale, "catalog.new.price_label") }), form.getByRole("button", { name: msg(locale, "catalog.new.create_product") })]);
    }

    // the products, as the new product page writes them: the item, where it is made, its recipe and its price
    const madeProducts = await list<NamedRow>(admin, "/items", { kind: "product" });
    const product = async (body: Record<string, unknown>, then: (id: number) => Promise<void>) => {
      const known = madeProducts.find((p) => p.name_en === body.name_en);
      if (known) return known.id;
      const { id } = await admin.post<{ id: number }>("/items", { kind: "product", unit_id: unit("pcs"), ...body });
      await then(id);
      return id;
    };
    const latteId = await product({ fulfilment: "to_order", name_en: LATTE.name_en, name_am: LATTE.name_am, category_id: category("hot").id }, async (id) => {
      await admin.put(`/items/${id}/stations`, { station_ids: [station("bar").id] });
      await admin.put(`/items/${id}/recipe`, {
        yield_qty: "1",
        yield_unit_id: unit("pcs"),
        lines: [
          { ingredient_item_id: ingredient("milk").id, qty: "0.25", unit_id: unit("L") },
          { ingredient_item_id: ingredient("coffee").id, qty: "0.018", unit_id: unit("kg") },
        ],
      });
      await admin.post(`/items/${id}/prices`, { price: "120.00" });
    });
    await product({ fulfilment: "to_stock", name_en: "Bread loaf", name_am: "ዳቦ", category_id: category("bread").id, production_station_id: station("bakery").id }, async (id) => {
      await admin.put(`/items/${id}/recipe`, {
        yield_qty: "20",
        yield_unit_id: unit("pcs"),
        lines: [
          { ingredient_item_id: ingredient("flour").id, qty: "8", unit_id: unit("kg") },
          { ingredient_item_id: ingredient("sugar").id, qty: "0.4", unit_id: unit("kg") },
        ],
      });
      await admin.post(`/items/${id}/prices`, { price: "25.00" });
    });
    await product({ fulfilment: "bought_in", name_en: "Bottled water", name_am: "የታሸገ ውሃ" }, async (id) => {
      await admin.post(`/items/${id}/prices`, { price: "30.00" });
    });

    for (const locale of GUIDE_LOCALES) {
      await open(locale, `/admin/catalog/?item=${latteId}`);
      await shot(locale, "catalog-photo", [
        page.getByRole("button", { name: msg(locale, "product.recipe"), exact: true }),
        page.getByTestId("photo-dropzone"),
        page.getByRole("button", { name: msg(locale, "product.save"), exact: true }),
      ]);
    }

    // --- suppliers and the opening stock ------------------------------------------------------------------------------------------------
    const supplier = { en: "Main flour supplier", am: "ዋና የዱቄት አቅራቢ", phone: "0911000001" };
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/inventory/suppliers/");
      const card = page.getByRole("region", { name: msg(locale, "inventory.suppliers.new"), exact: true });
      const name = card.getByLabel(field(locale, "inventory.suppliers.name"));
      await name.fill(locale === "am" ? supplier.am : supplier.en);
      const phoneField = card.getByLabel(msg(locale, "inventory.suppliers.phone"));
      await phoneField.fill(supplier.phone);
      await shot(locale, "suppliers-add", [name, phoneField, card.getByRole("button", { name: msg(locale, "inventory.suppliers.add") })]);
    }
    if (!(await list<{ name: string }>(admin, "/suppliers")).some((s) => s.name === supplier.en)) {
      await admin.post("/suppliers", { name: supplier.en, phone: supplier.phone });
    }

    // the count is typed in each item's base unit (OpeningStockScreen): 50 kg of flour is 50000 g at 0.095 birr a gram (95 a kilo), 20 L of
    // milk is 20000 ml at 0.06 birr a millilitre (60 a litre); the store runs no shifts, so its stock may change at any time
    const store = place("store");
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/inventory/opening/");
      const location = page.getByLabel(field(locale, "inventory.stock.location"));
      await location.selectOption(String(store.id));
      const flour = named(locale, ingredient("flour"));
      const milk = named(locale, ingredient("milk"));
      const flourCounted = page.getByLabel(fmt(locale, "inventory.opening.counted_named", { name: flour, unit: "g" }));
      const flourCost = page.getByLabel(fmt(locale, "inventory.opening.cost_named", { name: flour, unit: "g" }));
      await flourCounted.fill("50000");
      await flourCost.fill("0.095");
      await page.getByLabel(fmt(locale, "inventory.opening.counted_named", { name: milk, unit: "ml" })).fill("20000");
      await page.getByLabel(fmt(locale, "inventory.opening.cost_named", { name: milk, unit: "ml" })).fill("0.06");
      const save = page.getByRole("button", { name: fmt(locale, "inventory.opening.save", { count: 2 }), exact: true });
      await shot(locale, "opening-count", [location, flourCounted, flourCost, save]);
      if (locale === "am") {
        // saved through the page itself: one count_adjustment and one opening cost per line
        await save.click();
        await expect(page.locator("tbody").getByText(msg(locale, "inventory.opening.saved"), { exact: true })).toHaveCount(2, { timeout: 30_000 });
      }
    }
    expect((await list<{ id: number }>(admin, "/ledger", { per_page: 1 })).length, "the opening count wrote a stock movement").toBeGreaterThan(0);

    // a request from the store to the bar: it moves no stock until someone at the store confirms it, which needs the bar's shift open, so
    // it is only sent here, never confirmed
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/inventory/transfers/");
      await page.getByRole("button", { name: msg(locale, "inventory.transfers.new"), exact: true }).click();
      const dialog = page.getByRole("dialog", { name: msg(locale, "inventory.transfers.new") });
      const from = dialog.getByLabel(field(locale, "transfer.from"));
      await from.selectOption(String(store.id));
      const to = dialog.getByLabel(field(locale, "transfer.to_label"));
      await to.selectOption(String(place("bar").id));
      const item = dialog.locator("label").filter({ hasText: named(locale, ingredient("milk")) });
      await item.getByRole("radio").check();
      const quantity = dialog.getByLabel(fmt(locale, "transfer.qty", { unit: "ml" }));
      await quantity.fill("5000");
      const send = dialog.getByRole("button", { name: msg(locale, "transfer.send"), exact: true });
      // the dialog runs from From to Send request, a little taller than a tablet's screen: this picture is taken in a taller window too
      await page.setViewportSize({ width: TABLET.width, height: 960 });
      await shot(locale, "opening-transfer", [from, to, item, quantity, send]);
      await page.setViewportSize(TABLET);
      if (locale === "en") {
        await send.click();
        await expect(dialog.getByText(fmt(locale, "transfer.sent_from", { from: named(locale, store) }))).toBeVisible({ timeout: 15_000 });
      }
    }

    // --- payments --------------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/payments/channels/");
      const switchOff = pattern(locale, "adminPayments.channels.switch_off_named");
      const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: switchOff }) }).first();
      await shot(locale, "payments-channels", [
        row.getByText(msg(locale, "adminPayments.channels.on"), { exact: true }),
        row.getByRole("button", { name: switchOff }),
        row.getByRole("button", { name: pattern(locale, "adminPayments.channels.edit_named") }),
      ]);
    }

    const receipt = {
      business_name_en: BRAND.en,
      business_name_am: BRAND.am,
      address_en: "Main road, Addis Ababa",
      address_am: "ዋና መንገድ፣ አዲስ አበባ",
      phone: "+251 11 000 0000",
      tin: "0012345678",
    };
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/payments/receipts/");
      const nameEn = page.getByLabel(field(locale, "adminPayments.receipts.business_name_en"));
      await nameEn.fill(receipt.business_name_en);
      await page.getByLabel(field(locale, "adminPayments.receipts.business_name_am")).fill(receipt.business_name_am);
      await page.getByLabel(field(locale, "adminPayments.receipts.address_en")).fill(receipt.address_en);
      await page.getByLabel(field(locale, "adminPayments.receipts.address_am")).fill(receipt.address_am);
      await page.getByLabel(field(locale, "adminPayments.receipts.phone")).fill(receipt.phone);
      const tin = page.getByLabel(field(locale, "adminPayments.receipts.tin"));
      await tin.fill(receipt.tin);
      // the form runs from the business names to Save, taller than a tablet's screen: this one picture is taken in a taller window, so all
      // five markers are in it (the guide shows a picture at its own height)
      await page.setViewportSize({ width: TABLET.width, height: 1500 });
      await shot(locale, "payments-receipt", [
        nameEn,
        tin,
        page.getByRole("checkbox", { name: msg(locale, "adminPayments.receipts.printing_enabled") }),
        page.getByRole("radiogroup", { name: msg(locale, "adminPayments.receipts.paper_width") }),
        page.getByRole("button", { name: msg(locale, "adminPayments.receipts.save"), exact: true }),
      ]);
      await page.setViewportSize(TABLET);
    }
    await admin.put("/receipt-settings", { ...receipt, footer_en: null, footer_am: null, show_amharic: true, ethiopian_dates: true, paper_width_mm: 80, print_logo: false, printing_enabled: true });

    // --- tables ------------------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/tables/");
      await page.getByRole("button", { name: msg(locale, "tables.add_several"), exact: true }).click();
      const drawer = page.getByRole("dialog", { name: msg(locale, "tables.several_title") });
      const prefix = drawer.getByLabel(field(locale, "tables.field_prefix"));
      await prefix.fill("T");
      const from = drawer.getByLabel(field(locale, "tables.field_from"));
      await from.fill("1");
      await drawer.getByLabel(field(locale, "tables.field_to")).fill("8");
      await shot(locale, "tables-several", [
        prefix,
        from,
        drawer.getByText(pattern(locale, "tables.several_preview", { count: 8 })),
        drawer.getByRole("button", { name: fmt(locale, "tables.several_submit", { count: 8 }), exact: true }),
      ]);
    }
    const tables = await list<{ code: string }>(admin, "/dining-tables/manage");
    for (let n = 1; n <= 8; n++) {
      if (tables.some((t) => t.code === `T${n}`)) continue;
      await admin.post("/dining-tables", { code: `T${n}`, name_en: `Table ${n}`, name_am: `ጠረጴዛ ${n}`, seats: 4, sort: n });
    }

    // --- people --------------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      const card = page.getByRole("region", { name: msg(locale, "people.new_person"), exact: true });
      const cashier = STAFF[0];
      await card.getByLabel(field(locale, "people.field_name")).fill(locale === "am" ? cashier.name_am : cashier.name);
      await card.getByLabel(field(locale, "people.field_phone")).fill(cashier.phone);
      const role = card.getByLabel(field(locale, "people.field_role"));
      await role.selectOption(cashier.role);
      const language = card.getByLabel(field(locale, "people.field_language"));
      await language.selectOption("am");
      const secret = card.getByLabel(field(locale, "people.field_password"));
      await secret.fill("example-password");
      await shot(locale, "people-add", [role, language, secret, card.getByRole("button", { name: msg(locale, "people.add_person") })]);
    }
    // their passwords derive from the admin's, so no credential is written here
    const madeUsers = await list<UserRow>(admin, "/users");
    for (const person of STAFF) {
      if (madeUsers.some((u) => u.phone === person.phone)) continue;
      await admin.post("/users", { name: person.name, phone: person.phone, password: `${password}-${person.key}`, role: person.role, locale: person.locale });
    }
    const users = await list<UserRow>(admin, "/users");
    const user = (key: StaffKey) => {
      const person = found(STAFF, (p) => p.key === key, key);
      return found(users, (u) => u.phone === person.phone, `the ${key}`);
    };

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      const chef = user("chef");
      await page.getByRole("button", { name: fmt(locale, "people.manage_named", { name: chef.name }), exact: true }).click();
      const drawer = page.getByRole("dialog", { name: fmt(locale, "people.manage_title", { name: chef.name }) });
      const works = fmt(locale, "people.works_at", { station: named(locale, station("kitchen")) });
      const worksAt = drawer.getByRole("checkbox", { name: works, exact: true });
      await worksAt.check();
      const counts = drawer
        .getByRole("listitem")
        .filter({ has: page.getByRole("checkbox", { name: works, exact: true }) })
        .getByRole("checkbox", { name: msg(locale, "people.can_count_here") });
      await expect(counts).toBeChecked();
      await worksAt.evaluate((element) => element.scrollIntoView({ block: "center" }));
      await shot(locale, "people-manage", [worksAt, counts, drawer.getByRole("button", { name: msg(locale, "people.save_work_stations") })]);
    }
    const works = (at: StationCode) => [{ station_id: station(at).id, can_count: true, is_overseer: false }];
    await admin.put(`/users/${user("chef").id}/stations`, { assignments: works("kitchen") });
    await admin.put(`/users/${user("barista").id}/stations`, { assignments: works("bar") });
    await admin.put(`/users/${user("baker").id}/stations`, { assignments: works("bakery") });
    await admin.put(`/users/${user("cashier").id}/stations`, { assignments: works("till") });

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/people/");
      const waiter = user("waiter");
      await page.getByRole("button", { name: fmt(locale, "people.manage_named", { name: waiter.name }), exact: true }).click();
      const drawer = page.getByRole("dialog", { name: fmt(locale, "people.manage_title", { name: waiter.name }) });
      const codeButton = drawer.getByRole("button", { name: new RegExp(`^(${escapeRe(msg(locale, "people.pad_code_make"))}|${escapeRe(msg(locale, "people.pad_code_replace"))})$`) });
      await codeButton.click();
      const code = drawer.getByTestId("new-pad-code");
      await expect(code).toHaveText(/^\d{4}$/, { timeout: 15_000 });
      await shot(locale, "people-code", [code, codeButton]);
    }
    if (!(await list<UserRow>(admin, "/users")).find((u) => u.id === user("waiter").id)?.has_short_code) {
      await admin.post(`/users/${user("waiter").id}/short-code/reset`);
    }

    // --- devices: the front till, a computer nobody enrolled yet, opened by the admin on the till itself ---------------------------------
    const till = `guide-${run}-till-${uuid().slice(0, 8)}`;
    const tillContext = await browser.newContext({ viewport: TABLET });
    tillContext.setDefaultTimeout(30_000);
    try {
      const tillPage = await tillContext.newPage();
      for (const locale of GUIDE_LOCALES) {
        await openAs(tillPage, admin, `${locale}/admin/people/devices/`, { device: till });
        const card = tillPage.getByRole("region", { name: msg(locale, "devices.this_device"), exact: true });
        const name = card.getByLabel(field(locale, "devices.field_name"));
        await name.fill(locale === "am" ? "የፊት ካሻ" : "Front till");
        const kind = card.getByLabel(field(locale, "devices.field_kind"));
        await kind.selectOption("till");
        await shot(
          locale,
          "devices-enrol",
          [card.getByText(pattern(locale, "devices.this_code")), name, kind, card.getByRole("button", { name: msg(locale, "devices.enrol"), exact: true })],
          tillPage,
        );
      }
    } finally {
      await tillContext.close();
    }
    await admin.onDevice(till).post("/devices", { name: "Front till", fingerprint: till, kind: "till", client_uuid: uuid() });

    // --- shifts --------------------------------------------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/system/counting/");
      const rule = page.getByTestId("counting-rule-opening_count");
      await shot(locale, "shifts-rules", [
        rule.getByRole("switch", { name: msg(locale, "counting_rules.all_stations"), exact: true }),
        rule.getByRole("switch", { name: named(locale, station("kitchen")), exact: true }),
      ]);
    }

    const shiftStations = STATIONS.filter((s) => s.tracks_shifts).map((s) => station(s.code));
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/shifts/templates/");
      const card = page.getByRole("region", { name: msg(locale, "adminShifts.templates.new"), exact: true });
      await card.getByLabel(field(locale, "adminShifts.templates.name_en")).fill("Day");
      await card.getByLabel(field(locale, "adminShifts.templates.name_am")).fill("ቀን");
      const start = card.getByRole("group", { name: msg(locale, "adminShifts.templates.start"), exact: true });
      await start.getByLabel(field(locale, "adminShifts.templates.time_hour")).selectOption("6");
      const end = card.getByRole("group", { name: msg(locale, "adminShifts.templates.end"), exact: true });
      await end.getByLabel(field(locale, "adminShifts.templates.time_hour")).selectOption("18");
      const days = card.getByRole("group", { name: msg(locale, "adminShifts.templates.days"), exact: true });
      const onStations = card.getByRole("group", { name: msg(locale, "adminShifts.templates.stations"), exact: true });
      for (const s of shiftStations) await onStations.getByRole("checkbox", { name: named(locale, s), exact: true }).check();
      await shot(locale, "shifts-templates", [start, end, days, onStations, card.getByRole("button", { name: msg(locale, "adminShifts.templates.add"), exact: true })]);
    }
    const templates = await list<{ name_en: string; is_active: boolean }>(admin, "/shift-templates");
    if (!templates.some((t) => t.name_en === "Day" && t.is_active)) {
      await admin.post("/shift-templates", {
        name_en: "Day",
        name_am: "ቀን",
        start_time: "06:00",
        end_time: "18:00",
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        station_ids: shiftStations.map((s) => s.id),
        is_active: true,
      });
    }

    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/shifts/roster/");
      await shot(locale, "shifts-roster", [
        page.getByRole("region", { name: msg(locale, "adminShifts.roster.week"), exact: true }),
        page.getByRole("button", { name: pattern(locale, "adminShifts.roster.schedule_named") }).first(),
      ]);
    }

    // a reorder rule for the milk, over the whole branch, in its base unit (ml): at 10 L or less, order 40 L
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/inventory/reorder/");
      const card = page.getByRole("region", { name: msg(locale, "inventory.reorder.new"), exact: true });
      const item = card.getByLabel(field(locale, "inventory.reorder.item"));
      await item.selectOption(String(ingredient("milk").id));
      // "Whole branch" is the place the form starts with
      const where = card.getByLabel(field(locale, "inventory.reorder.place"));
      await expect(where).toHaveValue("");
      const minimum = card.getByLabel(field(locale, "inventory.reorder.min"));
      await minimum.fill("10000");
      const reorder = card.getByLabel(field(locale, "inventory.reorder.order_qty"));
      await reorder.fill("40000");
      await shot(locale, "shifts-reorder", [item, where, minimum, reorder, card.getByRole("button", { name: msg(locale, "inventory.reorder.save"), exact: true })]);
    }

    // --- finished: Admin > System lists every step done ---------------------------------------------------------------------------------
    for (const locale of GUIDE_LOCALES) {
      await open(locale, "/admin/system/");
      const card = page.getByRole("region", { name: msg(locale, "setup.title"), exact: true });
      const done = card.getByText(fmt(locale, "setup.progress", { done: 13, total: 13 }), { exact: true });
      await done.waitFor({ timeout: 30_000 }).catch(() => undefined);
      if (!(await done.isVisible())) {
        const rows = await card.getByRole("listitem").allTextContents();
        const doneMark = `(${msg(locale, "setup.state.done")})`;
        const pending = rows.filter((row) => !row.includes(doneMark)).map((row) => `  - ${row.replace(/\s+/g, " ").trim()}`);
        expect(done, `the setup checklist is not 13 of 13 (${locale}); the steps not done:\n${pending.join("\n")}`).toBeVisible();
      }
      await shot(locale, "finish-done", [done]);
    }
  });
});

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
