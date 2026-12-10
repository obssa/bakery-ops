# Phase 6 report — Fresh Counter redesign and product photos

Commit: `main` at `2f6bbd9` (pull request #123, the last Phase 6 change) · CI run: 41947773135, every one of its 40 jobs green · Deploy: 41958516079, 40 of 40 `@live` · Date: 2026-11-05

**The phase is claimed**: `phase_status.py claim-done 6` on 2026-11-05 at `2f6bbd9` with run 41947773135, tag `phase-6-complete`. All seventeen pull requests are merged: the
plan (#107), 6.1a to 6.1c, 6.2a and 6.2b, 6.3a to 6.3c, 6.4a to 6.4d with 6.4c's follow-up (#121), 6.5 (#120), the chain verify's time limit and the live run's timeout (#122), and the
shift's strip (#123). Phase 6 is the last phase in the manifest, so the strict gate now freezes `apps/` after `done_commit`; a later app change restates the claim, as pull request #106
did for Phase 5, and the tag stays where it is.

## Verdict

CLAIMED at `2f6bbd9`. The gate is built and green: the `gate:p6` tests (`Phase6GateTest`), the `gate-p6` job's Pest step on the compose stack, ADRs 0022 and 0023 accepted and listed
under `phases.6.adrs`, and this report. Phase 6 has no go-live checklist: it changes how the shop looks, not whether it may run (plan 10.3), so nothing in it waits for a sign-off.

## What was built, step by step

Each paragraph says what the step built as built (the As built notes under section 6 of `docs/phases/phase-6-plan.md`), not what the
plan intended. The steps ran two at a time on parallel branches, as the plan's waves give them.

**6.0 `phase-6/plan` (PR #107).** The plan, the design spec `docs/design/fresh-counter.md` (unchanged in its own commit), the manifest's
phase 6 with its CI jobs, the STATUS schema and `phase_status.py add-phase` with its tests, the skill's phase reference, `e2e-p6` and
`gate-p6` (informational until the claim), and the two Playwright projects `p6-product-photo` and `p6-a11y` with a `test.fixme`
placeholder each, carrying the phase's to-do marker so the phase could not close while one was left. Approved by Ramin on 2026-11-03
("check and then implement").

**6.1a `phase-6/item-images-api` (PR #109).** The three `orders->catalog` image cases committed red first, then `item_images` (M1) and
`items.image_id` (M2), and `ImageProcessor` split into public `load()`, `resample()` (onto white), `encodeScrubbed()` and `canWebp()`,
with `process()` built from them and its tests unchanged. Catalog: `ItemImage`, `CropRect` (a crop within 1 px of 4:3 snapped to the
largest exact 4:3 inside it; the 800 × 600 minimum checked on the snapped crop), `ProductPhotoPipeline` (thumb 320 × 240, card 800 × 600,
large 1600 × 1200 or the crop's size, never upscaled; WebP q82 or JPEG q85 by `catalog.images.format`), `ProductPhotos` (set and remove
in one transaction under the item's row lock, files written first under a temporary name), the `ItemImages` contract,
`POST`/`DELETE /items/{item}/image` (`catalog.manage`, idempotent, audited with the before and after ids) and the public
`GET /media/items/{sha}/{rendition}.{ext}` (one indexed select, `public, max-age=31536000, immutable`, a weak `If-None-Match`, 404 for an
unknown or soft-deleted sha). Eight `catalog.image.*` keys in both languages; `image` on the item payloads; OpenAPI and the ERD. ADR 0022
proposed, with notes on ADR 0015 and ADR 0006. `app/Modules/Orders` unchanged; the contract cases went green through Catalog alone.

**6.1b `phase-6/menu-images` (PR #111).** `MenuBuilder` reads `ItemImages::for` once per build and every menu entry gains `image`; the
menu's ETag moves with `catalog_version`. `bakery:prune-product-images {--days=30} {--dry-run}` (03:50 Addis Ababa time) deletes a
photo's files only when every row naming its sha, in any branch, was soft-deleted more than `--days` ago. The nightly backup hard-links
the `media` disk into `.media/` beside `.files/` (the manifest gained `media`), and `GET /system/status` gained `files.media_used_mb`
(a photo two products share counted once). The runbooks and the notes on ADR 0022 and ADR 0020.

**6.1c `phase-6/demo-photos` (PR #112).** 29 WebP demo photos of 1600 × 1200 (3.1 MB in all, no metadata) with `manifest.json` (five keys
an entry, Unsplash and Pexels pages and licences, no person named), `bakery:demo-product-images --branch= [--dry-run] [--force] [--as=]`
and `Phase6Seeder`, all through `ProductPhotos::set(..., 'demo')` with a centre crop. Only a demo branch, an uploaded photo never touched,
`--force` only on demo photos. `DemoSeeder::LAST_PHASE` is 6. STATUS `catalog.images` done.

**6.2a `phase-6/web-tokens` (PR #108).** The tokens in `globals.css` `@theme` (the `neutral` remap, `ground`, `brand`, the `night-*`
tokens, Inter first, the floating shadow and the motion tokens under `motion-safe:`), `@fontsource-variable/inter` 5.3.0, `lucide-react`
1.59.0 and `@axe-core/playwright` 4.14.0. The primitives restyled in place with their names and props, and `IconButton`, `Chip`,
`MoneyInput`, `Switch`, `SegmentedControl`, `Card`, `Stat`, `Avatar`, `EmptyState`, `Skeleton`, `Table` and `ProductImage` added (its
`srcSet` never lists an upscaled width; its placeholder an icon chosen from the category's name and the product's initials). `web-build`
fails an export that names a Google Fonts host or lacks either font. ADR 0023 proposed. No selector changed.

**6.2b `phase-6/web-shell` (PR #110).** The 68 px station top bar, the 264 px admin sidebar (a drawer below 1024 px), `PageHeader`'s
Amharic twin, the split sign-in screen with its self-hosted photo, the start page, not-found and `DeviceGate` on `EmptyState`.
`e2e/support/a11y.ts` and `a11y.spec.ts` replaced the first placeholder (sign-in in `en` and `am`). STATUS `web.design-system` done. No
selector changed.

**6.3a `phase-6/web-pad` (PR #113).** The pad rebuilt region by region from the Pad board after Ramin compared the live screen with the
canvas: one station top bar for every station screen (`useStationHeader`, `StationHeaderActions`), the search, the category chips, the
photo grid of `ProductCard`, the 368 px order panel with thumbs and the "Tables" sheet, the lock screen's 72 px keypad. The service
worker's `CacheFirst` route for `/api/v1/media/` (`product-images`, 400 entries, 30 days), grepped by `web-build`. `product-photo-pad.spec.ts`
and the pad in `p6-a11y`; `e2e/p6/screens.spec.ts` and the `screens` artifact. Specs moved with the screen: the tables behind "Change",
"My orders" behind its bar button, the cart total as "ETB 330.00".

**6.3b `phase-6/web-kds-till` (PR #114).** Kitchen night scoped to the displays (the `kitchen-night` class remaps the scales onto the night
tokens), the Kitchen board's columns, tickets and stock strip, no photos; the Till board's waiting list with thumbs, the pay sheet beside
it from 1024 px, the 64 px channel grid, typed cash received with the change, quick cash keys and the receipt panel. `useProductImages`
(the catalog's one query key). The shift as a menu in the bar (`ShiftBar look="menu"`). Specs moved with the screen: Void from the card to
the sheet, typed cash instead of the keypad, the shift's menu opened first, the drawer's figure opened from its button.

**6.3c `phase-6/web-production` (PR #115).** The production board's four columns of cards with thumbs, one 48 px action per column, the
request card as a non-modal panel over the right-hand columns, "Display case" and "New batch" in the bar, waits printed one way
(`lib/durations.ts`), and the count screen on the primitives. One spec step added (`p3-opening-prefill` opens the shift's menu). STATUS
`web.stations` done.

**6.4a `phase-6/web-admin-today` (PR #116).** The admin frame as the board draws it (no station bar on an admin page; the sidebar holds
the mark, the sections, the stations, the sync chip, the bell and the account menu), Today (KPIs against the same weekday a week before,
sales by hour, top sellers with thumbs, channels, stock alerts, shifts, system; "My figures" for a person without `analytics.view`), and
the catalog list (one kind at a time, the board's columns, the table or pad-card grid, "Add product" in a drawer). Specs moved with the
screen: h1 "Today", the account menu for the language and the dates, the new item drawer, one kind at a time.

**6.4b `phase-6/web-photo-manager` (PR #118).** The product page built from the ProductPhoto and PhotoStates boards: the breadcrumb, the
title row (the name with its Amharic twin, the menu and stock chips, "Recipe and cost", "Take off the menu" and one "Save changes" for
both cards), Details and Refunds beside the sticky Photo card. The recipe (prices and cost, versions, publishing, the scaled preview,
comparing) moved unchanged behind "Recipe and cost", a 768 px drawer. The Photo card: the dashed 4:3 dropzone (a label around the file
input, so the keyboard reaches it and a tablet offers its camera), the drag-over state, the framing step (drag, pinch, a "Zoom" range
from 1× to 3×, the arrow keys, the rule-of-thirds overlay), the quality line, the live preview as the real pad card and a 48 × 36 line
thumb, the upload with its progress (`lib/api/upload.ts`, an `XMLHttpRequest` with the client's headers; one Idempotency-Key and one
`client_uuid` per photo and crop; never the outbox), "Added by … · date · W × H", Replace, Remove behind its dialog, and the refusal in
the server's words. `lib/images/frame.ts` sends whole pixels, exactly 4k × 3k inside the photo; `downscale.ts` gained the presets (product
photos 2400 px and JPEG 0.9, receipts unchanged). `product-photo.spec.ts` replaced the last placeholder and its to-do marker; the product
page in `p6-a11y` (`a11y-product.spec.ts`); `docs/handbook/product-photos.md`.

**6.4c `phase-6/web-admin-sell-make` (PR #117).** Orders, the order record, Payments with its methods, reconciliation and receipt settings,
Stock, the Ledger, Purchases, Suppliers, Transfers, Reorder and the Planner, each beside the catalog list on the canvas, through shared
patterns (`components/admin/kit.tsx`: `SectionTabs`, `Toolbar` and its segments, selects, fields and checks, `SearchBox`, `TableCard`,
`InnerTable`, `Notice`, `FORM_GRID`, `Fact`, `ProductThumb`) and the title row's Amharic twin (`lib/twin.ts`). The Orders board's columns as
the production board draws them, with a stack of each order's photos; the record's details, lines, timeline, payments, receipt and refund;
the reconciliation's four Stats and compact tables that fit the page. Green means money confirmed only; no blue tab or green notice is
left on these screens. Web only, and no Playwright selector changed.

**6.4c follow-up `phase-6/web-admin-sell-make` (PR #121).** From the CI captures and the coordinator's review. The Payments list loses its
own number column (the number sits under the time, `#88 · by …`), so the chevron shows whole at 1440 × 900. Transfers' source line wraps,
the order record's two columns start at 1400 px instead of 1280, and the planner's Baker and Assign become one column. `adminPayments.list.col_payment`
and `planner.col_assign` are removed from both languages.

**6.4d `phase-6/web-admin-team-insight` (PR #119).** People, Devices, the Shifts overview, a count's review, the history, notes, reasons,
templates, replay and roster, Analytics with its pages, the Audit log and System, on 6.4c's patterns (`components/admin/rows.tsx` adds a
table card's grey rows while its first read is pending). Analytics has the board's KPI row, Today's share bars, each product's photo and
the charts in one style (`components/charts/*`: brand-600 for the point that matters, brand-100 for the rest, no gradient, no blue). System
is a card per part with its state as a chip, and shows what the live product photos take (`files.media_used_mb`, from 6.1b). Web only, and
no Playwright selector changed. STATUS `web.admin` done.

**6.5 `phase-6/gate` (PR #120), this step.** `Phase6GateTest` (`gate:p6`, six cases): a 2400 × 1800 upload through the API gives the three
sizes in the format `auto` picks on the host; a 1000 × 750 crop keeps 1000 × 750 as large and draws exactly that rectangle; a 799 × 600
crop and a 640 × 480 photo are `too_small` in both languages and store nothing, 800 × 600 passes; signed out, each rendition answers with
its type, `public, max-age=31536000, immutable`, its ETag and nosniff and no cookie, 304 to a strong or weak `If-None-Match`, 404 for an
unknown sha, the other extension, a replaced and a removed photo; the demo bakery seeded as `e2e-p6` seeds it (every phase,
`Phase6Seeder` last) has a live demo photo on every product, its files on the media disk and its card served; and the `media` disk is the
local disk under `storage/`, with `public/` unchanged by an upload, a replace and a remove on the real disk and by the whole seed. The
`gate-p6` job loads the API image, starts `app` on the compose stack, puts an empty `.env` in it and runs `pest --group=gate:p6` with
`IDENTITY_REQUIRE_DEVICE=false`, failing when it ran nothing or on a skip or a warning, then `gate_check` (25 minutes). ADRs 0022 and 0023
accepted with their dated notes, the manifest's `phases.6.adrs`, the skill's `ci-cd.md` and `traps.md`, and this report. One fix to
`scripts/gate_check.py` (both copies): it looks for a Pest runner only when it runs tests, and gives the Docker probe 60 s, because with
`--no-tests` on a PC whose Docker engine was stopped the probe never returned and the gate hung before its first row.

## Gate criteria (from the manifest `phases.6.gate.criteria`)

| # | Criterion | Evidence | Result |
|---|---|---|---|
| 1 | `p6-product-photo`: an admin drops a photo, frames it to 4:3 and saves it; the pad card and the order line show it; replace changes the URLs; remove brings the placeholder back; the menu's ETag moves each time | `e2e/p6/product-photo.spec.ts` (6.4b), `product-photo-pad.spec.ts` (6.3a), the logic specs, in `e2e-p6` | green at `213c6a8` |
| 2 | `p6-a11y`: axe on login, pad, KDS, till, production, admin Today and catalog, in `en` and `am`: no serious or critical violation, contrast included | `a11y.spec.ts`, `a11y-stations.spec.ts`, `a11y-product.spec.ts` (6.4b), and `a11y-admin.spec.ts` (6.5), in `e2e-p6` | green at `213c6a8` |
| 3 | `gate:p6` (`Phase6GateTest`): the three sizes, the 1000 × 750 crop, `too_small`, the media route's headers, 304 and 404, every demo product with a photo after `Phase6Seeder`, no photo under `public/` | `gate-p6`'s Pest step; see "The gate run of step 6.5" | green |
| 4 | every p0 to p5 Playwright project and `gate-p0` to `gate-p5` stay green in the same run; selectors move only where the plan names the spec and the reason | `e2e-p0` to `e2e-p5`, `gate-p0` to `gate-p5`; the specs each step changed are listed under "Specs that changed" | green at `213c6a8` |
| 5 | ADRs 0022 and 0023 accepted; no phase 6 to-do marker left | `gate_check`'s ADR and marker rows, under "Before the claim" | PASS |

The claim rests on run 41947773135 at `2f6bbd9`, under "The claim run on `main`".

## CI evidence

### Figures recorded in the As built notes

| What | Figure | Where |
|---|---|---|
| Upload race | 30 forked rounds each for one `client_uuid` twice and for two photos on one product; locally 27 of 30 rounds raced on the unique index | `ItemImageRaceTest` (6.1a) |
| Menu reads | one `item_images` read and the same query count for 2 or 8 photos | `MenuImageTest` (6.1b) |
| Demo photos | 29 files, 38 to 197 KB each, 3.1 MB in all, 1600 × 1200, one VP8 chunk, no EXIF, XMP or ICC | `DemoPhotoManifestTest` (6.1c) |
| Fonts | Inter's seven subsets add about 220 KB to the shell cache; the export names no Google Fonts host | `web-build` (6.2a) |
| Login photo | 960 × 1500, 157 KB, precached with the shell | 6.2b |
| Kitchen night contrast | every text pair 4.5:1 or more: neutral-600 on white 6.9:1, brand-700 on brand-50 8.2:1, amber-800 on amber-50 8.2:1, red-700 on red-50 7.9:1, text on the accent 9.2:1 | 6.3b |
| Framing maths | 1200 random views, each a whole, exactly 4:3 rectangle inside the photo; 1.2× of 1600 × 1200 is 1332 × 999, which the server keeps | `product-photo-logic.spec.ts` (6.4b) |
| Logic specs | `product-photo-logic` 18 cases (6.2a) and 11 framing cases (6.4b); `product-photo-thumbs-logic` 10 (6.3b); `screens-durations-logic` (6.3c) | `p6-product-photo`, `p6-a11y` |

### The last full runs before this step

- **Run 41770822752** (`main` after 6.4a, every job green, 87 minutes): `e2e-p6` 54 passed and 1 skipped (the last placeholder, until 6.4b) in 1.7 minutes
  (job 3 m 55 s); its `DemoSeeder` 48.6 s, three days of history played in 19 s. `gate-p6` 6 s, `gate_check` only.
- **Run 41792176700** (this PR at `bb9e8e5`, with 6.4b merged, every job green, 83 minutes): `e2e-p6` 81 passed, none skipped, in 1.7 minutes.

### The gate run of step 6.5

- **Run 41816119723, attempt 2** (this PR at `213c6a8`: 6.4b, 6.4c and 6.4d merged, the admin pass and the names in; every one of its 40 jobs green):
  - `gate-p6`'s Pest step: `gate:p6` **6 passed, 141 assertions, 25 s, no skip or warning**, on the compose stack in the API image; the seed case 18.5 s. Then `gate_check`
    **PASS (0 failed, 0 warnings, 17 checks)**, informational because the phase is open. The job took 1 m 34 s.
  - `e2e-p6`: **100 passed, none skipped, in 3.2 minutes** (job 5 m 55 s), both admin passes among them; `DemoSeeder` 48.6 s.
  - `e2e-p2` green on the grouped figures, and `e2e-p4` green on the reconciliation's longer drill name.
  - `mod-shifts` 18 m 16 s (12 m 39 s in the run above), which is why it now has 30 minutes.
- **Attempt 1 of that run** failed with no failed job: `mod-orders`, `gate-p0` and `backup-drill` have no job record, and what needs them was skipped. `main`'s run 41815631204 at
  `5fd19f0` ended the same way minutes apart, with `mod-orders` and `backup-drill` missing. It looks like a GitHub fault in creating those jobs, not the code, though that is
  inferred from the timing and the missing records. `gh run rerun --failed` was refused; a full rerun passed.

### The claim run on `main`

- **Run 41947773135** (`main` at `2f6bbd9`, every one of its 40 jobs green, about 97 minutes):
  - `gate-p6`, job 127018424484: `gate:p6` **6 passed (141 assertions)**, then `gate_check` **PASS (0 failed, 0 warnings, 17 checks)**, informational until the claim.
  - `e2e-p6`: **133 passed in 3.9 minutes**, up from 100 at step 6.5 with the specs added since, the shift's strip among them.
- **Deploy 41958516079** of that commit: **40 of 40 `@live`** in 17.6 minutes, health ok, 106 migrations.
- **On the live URL after that deploy** (read only, as the demo admin, at 1180 × 820 and 390 × 844): on the till and the kitchen display the shift's panel is closed after load and the
  strip shows; on the production board, whose shift was open, no strip shows; none of them scrolls sideways.

### The strict gate on the claim commit

- **Run 41961434691** (`main` at `341befe`, the claim, documents only). Attempt 1: `mod-production` failed in `ProductionBatchRaceTest` (see "Known gaps"), so what needs it was skipped, `gate-p6` and the deploy among them.
  Attempt 2, `gh run rerun --failed`: every one of its 40 jobs green, `gate-p6` job 127062675907 strict.
- **Deploy 41972374091** of that commit: **40 of 40 `@live`** in 17.8 minutes, health ok. Tag `phase-6-complete` on `2f6bbd9`.

## The screens reviewed against the canvas

Every step that rebuilt a screen captured it in `e2e/p6/screens.spec.ts` (in `p6-a11y`, on the demo bakery seeded with `SEED_PHASE=6`,
so with its demo photos): stations at 1180 × 820, admin pages at 1440 × 900, in `en` with one `am` capture per screen, after the screen's
loading lines were gone, its fonts and photos drawn and its animations ended. `e2e-p6` uploads them as the artifact `screens` on every
run. The process (the brief's rule of 2026-11-03) has the coordinator compare each step's captures with its board (`Main`, `Login`, `Pad`,
`Kitchen`, `Till`, `Production`, `Admin`, `CatalogList`, `ProductPhoto` and `PhotoStates`) before merging it, and Ramin look at the live URL;
this report lists what was captured and the differences the steps recorded, and does not itself sign the comparison. No capture is compared
by a machine (ADR 0023, no golden screenshots).
The last run read for this report (run 41816119723, attempt 2, at `213c6a8`, before PR #121) holds 60 captures, all at their step's size (`-1180x820`
stations, `-1440x900` admin) unless named:

| Board | Step | Captures (`en`; "+ am" has an Amharic one too) |
|---|---|---|
| Pad | 6.3a | `pad` + am, `pad-locked`, `pad-tables`, `pad-orders` |
| Kitchen | 6.3a, 6.3b | `kds-kitchen` + am, `kds-bar`, `kds-kitchen-screens-menu` |
| Till | 6.3b | `till` + am, `till-cash` |
| Production | 6.3c | `production` + am, `production-card`, `production-new-batch`, `production-display-case` |
| Main (the spec's primitives) | 6.3c | `count` + am |
| Admin | 6.4a | `today` + am, `today-820x1180`, `admin-drawer-820x1180` |
| CatalogList | 6.4a | `catalog`, `catalog-grid`, `catalog-new-item` |
| ProductPhoto, PhotoStates | 6.4b | `product-photo` + am, `product-framing`, `product-framing-page`, `product-empty`, `product-refusal` |
| none: built beside CatalogList | 6.4c | `orders`, `orders-timeline`, `order-record`, `payments` + am, `payments-channels`, `payments-reconciliation`, `payments-receipts`, `inventory` + am, `inventory-ledger`, `inventory-purchases`, `inventory-purchase`, `inventory-suppliers`, `inventory-transfers`, `inventory-reorder`, `planner` |
| none: built beside CatalogList and Admin | 6.4d | `people` + am, `devices`, `shifts`, `shifts-roster`, `shifts-history`, `analytics` + am, `analytics-sales`, `audit`, `system` |

The Login board has no capture, because 6.2b came before the spec; `p6-a11y` opens sign-in but takes no picture. The run on this report's head is the
one to read for the Payments list, because PR #121 changed it after these captures.

### Where the screens still differ from the boards

From the As built notes, for the review on the live URL:

- **The station screens** (6.3a to 6.3c): the pad keeps "Send order" and has no "Save draft" (the specs read "Send order", and a waiter's
  cart is kept while the pad is locked, so there is no draft); "Total" and Send carry no Amharic twin (the twins shown are data: table and
  product names). On the KDS the timer chip carries an icon as well as its word, the stock strip's chips carry a 44 px "Request transfer"
  button, and "Ready" is no longer offered on a line still new (the board has Accept there). The till's sheet keeps the amount on the
  method line and Close and Void at its top right, which the board does not draw; the receipt's code and link come only with the payment
  (the API has no receipt before it), so the board's code is a dashed place until then. The production board's columns keep the names the
  specs read (Requested, In progress, Pending confirmation, Done today), not the spec's "In the oven" and "Check and confirm"; its oven
  progress bar is not drawn (Q5); its request card opens as a panel over the right-hand columns, not as a column beside the board.
- **The admin frame and Today** (6.2b, 6.4a): no "Refunds" row (Q2) and no branch name or switcher (Q3: no endpoint every role may read
  names the branch); Today's top sellers carry 52 × 39 thumbs (the board's size; the plan said 44 px) and read the overview's figures
  instead of `/analytics/items` and `/analytics/channels`; the catalog table no longer shows the kind, unit, SKU or refund settings of a
  product (the product page does).
- **The product page** (6.4b): "Recipe and cost" is a button the board does not have; the fulfilment has the API's three choices at 44 px
  (the board's two at 36 px have no place for a product bought in); the card's buttons are 48 px with 16 px text (15 on the board); the
  preview is the real pad card, so its price reads "ETB 65.00" with the "More" dots and its stock chip shows only when the API says low;
  the drag-over line says "JPG, PNG or WebP" where the board names the file and its size (a browser hides both until the drop); the
  upload's line leaves out the board's "On a weak line the upload waits in the queue" (an admin upload is never queued); the page's
  "Saved." status line is not on the board.
- **Sell, Make, Team, Insight and System** (6.4c, 6.4d): the canvas draws no board for most of these screens, so each was built beside the
  catalog list and the Admin board, from their patterns (spec 4.4). What a person should look at is whether they read as one product,
  not whether they match a drawing.
- **Sign-in** (6.2b): no "Staff code" tab (Q1) and no eye button on the password field (its name, "Show password", would also answer
  `getByLabel("Password")`).

### After the screens: the shift's panel covered the page (phase-6/shift-strip)

Ramin, with a screenshot of the till, on phone and laptop: the shift's floating panel opened by itself whenever the shift needed someone,
and "it's hiding what's under it". 6.3b had moved the shift into a menu in the top bar as the boards show it; the auto-open kept the prompt
in view, but over the work. Now the panel opens only on a tap, and the prompt is a strip in the page's flow under the bar with the state and
its one main action, in amber for a refusal, which covers nothing (fresh-counter.md 3, "The shift's states"). The boards draw no such state,
so there is no board to match. The till's cash panel closes the same way, and both panels are placed under the bar's real height, which wraps
on a phone. The strip's captures at 390 px also showed the till's waiting list scrolling sideways on the demo bakery's order cards; its one
column may no longer grow past the window, and `screens.spec.ts` now fails if those captures scroll sideways.

## Added to step 6.5 by the coordinator

**The admin accessibility pass.** `p6-a11y` had not covered the screens of 6.4c and 6.4d. `e2e/p6/a11y-admin.spec.ts` now reads Orders with a
card's timeline open, Payments with its Reconciliation, Stock, People, Shifts with its Handover notes, Analytics, the Audit log and System,
in `en` and in `am`, as the demo bakery's admin at 1440 × 900. It is a light pass: the main page of each section, not every sub-page and not
every state. A pass reads every screen and fails once at its end, naming every serious or critical finding. What it found:

Nothing serious or critical: both passes were green on their first run (`e2e-p6` of run 41816119723, attempt 2, at `213c6a8`). Two limits on
what that proves:

- **The pass has never been seen failing.** The names in the table below were changed before it first ran, from the rule and from reading
  the code, so this run does not show that it would have caught them.
- **It reads only what the seed draws.** With all four shifts open, the Shifts page has no "Open the count" (capture `shifts-1440x900-en`),
  and the reconciliation's drill link needs a non-cash channel with a payment lacking its photo (`canDrill`), which the top of the seeded page
  does not show. `e2e/p6/a11y-names-logic.spec.ts` (13 cases, no page) therefore checks the five names from the dictionaries in both
  languages, with axe's own reading of words, and has one case that must fail (the old "ትዕዛዝ 22ን ክፈት" does not hold "ትዕዛዝ 22"). It passed
  locally; its first CI run is the one on this report's head.

**Names that hold the words their controls show** (axe's `label-content-name-mismatch`, WCAG 2.5.3, which compares whole words):

| Control | Old name | New name | Specs |
|---|---|---|---|
| Shift notes, Show and Hide | "Show the notes of …", "Hide the notes of …"; am "የ{label} ማስታወሻዎችን አሳይ" | "Show notes · …", "Hide notes · …"; am "ማስታወሻዎችን አሳይ · …" | none selects them |
| Running shifts, Open the count | "Open the count at {station}"; am "በ{station} ያለውን ቆጠራ ክፈት" | "Open the count · {station}"; am "ቆጠራውን ክፈት · {station}" | none selects them: the p3 specs read the station shift bar's own "Open the count", which does not change |
| Admin order card (am) | "ትዕዛዝ {no}ን ክፈት" beside "ትዕዛዝ {no}" | "ትዕዛዝ {no}፦ ክፈት" | none: p1 and p4 read the English name, unchanged |
| Admin Void order (am) | "ትዕዛዝ {no}ን ውድቅ አድርግ" beside "ትዕዛዙን ውድቅ አድርግ" | "ትዕዛዙን ውድቅ አድርግ · {no}" | none: p4 reads the English name, unchanged |
| Reconciliation's drill link | "Show the payments without a photo: {channel}, {day}", showing only the count | the same words, then " · {count}" | none changed: `p4 pay-admin` and `dashboards-live` match the opening words as a substring |

**From the coordinator's screen review.** Large stock figures read "25000 g" on the admin's stock screens; they now read "25,000 g" on
Stock, the Ledger, Purchases, Transfers and Reorder, through `qtyFigure` (`trimDecimal` and `groupDigits` on the decimal string, never a float).
A field a person edits stays ungrouped, and the KDS strip keeps its "1000 g". `p2-purchase-transfer`'s fixture changed with it, because it
reads the figure on those screens: `after.onHandText` "20,000 g", `rule.reorderText` "50,000 g" and `ask.text` "5,000 g". The Payments table's
clipped chevron at 1440 × 900 was the review's other item; it is fixed in PR #121, so this step's own fix was reverted (`9e6a5a1`) to leave one.

**From the live site: Today's words before the first sale.** Today said "not built yet", which is an engineer's phrase, on a day with no sale so far; nothing is broken, the
figures simply follow the first sale. `today.updated_never` is now "no figures yet", `today.not_built` "No figures yet" and `today.not_built_long` "Today's figures appear a
few minutes after the first sale.", with their Amharic twins ("ገና አሃዝ የለም" and "የዛሬ አሃዞች ከመጀመሪያው ሽያጭ ከጥቂት ደቂቃዎች በኋላ ይታያሉ።", written here and not reviewed by a fluent
reader). Analytics' "Days not built" notice is another feature and is unchanged. No spec reads the old Today strings: `p4 dashboards-live` reads the analytics notice's "7 days of
this range are not built yet", and only a comment in `screens.spec.ts` used the words. 6.4a's As built note keeps the old string as what that step built.

## Known gaps

Not fixed in Phase 6; none blocks the claim:

- **Names the admin pass does not reach** (a comparison of each `_named` and `_aria` message with its base message, not an axe run, so a
  base message that is not what the control shows reads as a false alarm): `pad.cancel_order_aria` (am),
  `inventory.reorder.edit_named` (en, am), `adminShifts.templates.edit_named`, `reasons.edit_named` and `roster.people_named` (am), and
  `adminPayments.channels.remove_confirm_named` (en, am). They sit on sub-pages or in states the light pass does not open, and were left
  as they are.
- **Four catalog messages no screen shows** (6.4b): `catalog.refund_save`, `refund_saving`, `refund_saved` and `refund_settings_intro`
  stay in both dictionaries (6.4b left them to keep clear of 6.4a's edits beside them, open at the time); a later clean-up removes them.
- **The service worker's photo cache is not proved in CI**: CI serves `next start`, which has no `sw.js`. `web-build` greps the export's
  `sw.js` for the route, and the server runbook's tablet check ("On the tablets") covers it on the live host.
- **The prune's one race** (6.1b): an upload of exactly the same bytes as a photo past its 30 days, between the upload's "files already
  there" check and its commit, while the prune deletes them, leaves a placeholder until the photo is uploaded again. At 03:50, for a photo
  nobody showed for 30 days.
- **Files of a failed write** (6.1a): files are written before the photo's transaction, so a transaction that then fails leaves
  content-addressed files no row names; a retry reuses them, and the prune (which sweeps rows) never removes them.
- **The live Demo Bakery's photos** went up through the app's own upload API as the demo admin, not through
  `bakery:demo-product-images`: the host refused SSH from the coordinator's PC at the time. All 29 are attached, but their rows read
  `origin = upload`, so the command's `--force` does not replace them; the product page's Replace does.
- **Verifying a long hash chain is slow**: `GET /locations/{location}/chain/verify` rebuilds every link from the live rows, 35 s for 328
  links on the live host (0 failures). That passed PHP's 30 s limit and answered a 500 on the E2E branch, whose chains grow with every
  `@live` run; the Demo Bakery has one link. This read now gets 90 s, under Cloudflare's 100 s, which holds about 850 links at that
  speed. The hash logic is unchanged. The lasting fix is to verify in pages or in a background job.
- **The station top bar is tall on a phone**: it wraps to between 173 and 232 px, and the shift's strip adds 113 px, so with a count in progress on the till the page starts about 338 px down
  an 844 px screen. Nothing overlaps or scrolls sideways, and the bar scrolls away with the page. Compacting it was outside the strip's brief; it is Ramin's call.
- **One deadlock in a batch race test, cause not proven**: on `341befe`, whose app code is that of `2f6bbd9`, `ProductionBatchRaceTest`'s "two people confirm one batch" failed its last assertion:
  the engine's deadlock counter moved from 0 to 1. Every business check of its 15 rounds passed (both answers 200, one set of movements, one audit row, the right balances, the ledger oracle agrees), and the rerun passed.
  A deadlock in the confirm's own transaction would have answered an error: the audit transaction does not retry, and the ledger's retry does not apply to a nested batch. So the likely victim is a statement that
  swallows it, Laravel's `DatabaseLock` prune or release on `cache_locks`, which ignore concurrency errors on purpose. That is an inference: the job does not record `SHOW ENGINE INNODB STATUS`, and the counter is global.
  The lasting fix is to capture the engine's status when the counter moves, then narrow the assertion if that is the cause; a change to the test restates the claim.
- **Phase 5's open items are unchanged**: device enforcement stays off on the live host until Ramin's word; the live restore drill waits
  for its scratch database; the off-site hook stays off; the display-case COGS gap and the other Phase 4 gaps (`phase-5-report.md`, "What
  is open").

## New Amharic keys for the reviewer (plan 10.2 Q14)

Every new string was written in both languages in the step that added it (strict parity in `i18n-check`), and `docs/i18n/am-review.csv`
was regenerated each time; a reviewer fills its `correction` column and `scripts/i18n_import.py` applies it in a PR of its own. They do not
block the gate: the `am-reviewed` sign-off of Phase 5 stands. From Phase 5's `done_commit` to this step:

**The web's messages (`apps/web/messages/am.json`): 271 new, 13 reworded, 32 removed.**

| Namespace | New | Keys |
|---|---|---|
| `admin` | 9 | `group_sell`, `group_make`, `group_team`, `group_insight`, `open_sections`, `close_sections`, `today`, `group_stations`, `account_menu` |
| `adminPayments` | 2 | `receipts.text_title`, `receipts.print_title` |
| `catalog` | 30 | `intro_products`, `intro_ingredients`, `add_product`, `add_ingredient`, `search`, `search_label`, `clear_search`, `no_match`, `filter_category`, `all_categories`, `view`, `view_table`, `view_grid`, `grid`, `col_product`, `col_ingredient`, `col_sold_from`, `col_price`, `col_status`, `col_open`, `sold_display`, `status_active`, `status_in_use`, `status_hidden`, `status_new`, `price_none`, `add_photo`, `open_item`, `close`, `categories_intro` |
| `common` | 2 | `wait_hours`, `wait_days` |
| `inventory` | 1 | `stock.clear_search` |
| `kds` | 10 | `feed_live`, `feed_stale`, `column_new`, `column_cooking`, `column_making`, `column_ready`, `column_new_empty`, `column_cooking_empty`, `column_making_empty`, `column_ready_empty` |
| `login` | 2 | `station_hint`, `forgot` |
| `pad` | 21 | `code_entered`, `acting_prefix`, `acting_role`, `close`, `orders_button`, `tables_title`, `table_title`, `no_table`, `change_table`, `change_table_aria`, `tab_all`, `search`, `search_clear`, `search_none`, `unavailable_said`, `line_edit`, `done`, `order_note_add`, `items_count`, `subtotal`, `view_order` |
| `photo` | 50 | `title`, `meta_empty`, `meta_drag`, `meta_opening`, `meta_framing`, `meta_saving`, `meta_on_menu`, `meta_off_menu`, `drop`, `browse`, `drop_now`, `drop_types`, `rules_empty`, `rules_drag`, `placeholder_note`, `frame_label`, `frame_help`, `frame_alt`, `drag_chip`, `zoom`, `zoom_value`, `quality_sharp`, `quality_soft`, `quality_small`, `preview`, `preview_pad`, `preview_line`, `line_qty`, `use`, `choose_another`, `cancel`, `rules_framing`, `uploading`, `upload_label`, `percent`, `uploading_note`, `added_by`, `added_demo`, `added_on`, `replace`, `remove`, `remove_title`, `remove_body`, `remove_confirm`, `remove_keep`, `refused_type`, `refused_unreadable`, `read_only`, `saved`, `removed` |
| `product` | 26 | `breadcrumb`, `on_menu`, `off_menu`, `stock_left`, `stock_none`, `place_display`, `place_to_order`, `ingredient`, `take_off`, `put_back`, `taken_off`, `put_back_done`, `recipe`, `save`, `saved`, `nothing_changed`, `read_only`, `details`, `field_name_en`, `field_name_am`, `field_price`, `price_since`, `price_none`, `check_names`, `check_price`, `close` |
| `production` | 28 | `chip_stock_out`, `chip_made`, `chip_wasted`, `meta_started`, `meta_started_anon`, `meta_waited`, `meta_overseer`, `meta_confirmed`, `meta_done`, `action_accept`, `action_start`, `action_finish`, `action_confirm`, `action_of`, `display_case`, `display_case_short`, `new_batch`, `new_batch_title`, `new_batch_product`, `new_batch_choose`, `new_batch_need_product`, `new_batch_none`, `new_batch_qty`, `new_batch_qty_in`, `new_batch_qty_hint`, `new_batch_note`, `new_batch_send`, `new_batch_cancel` |
| `shell` | 9 | `sync_online`, `sync_sending`, `sync_offline`, `sync_offline_waiting`, `sync_conflicts`, `sync_online_short`, `sync_sending_short`, `sync_offline_waiting_short`, `sync_conflicts_short` |
| `system` | 1 | `files.media` |
| `till` | 19 | `queue_heading`, `queue_count`, `queue_items`, `queue_items_qty`, `pick_title`, `pick_body`, `settled_hint`, `open_order_aria`, `all_served`, `quick_cash`, `change_label`, `cash_hint`, `channel_needs_photo`, `channel_needs_reference`, `channel_needs_both`, `receipt_title`, `receipt_after_payment`, `receipt_printing_off`, `print_off` |
| `today` | 61 | `title`, `date_line`, `date_line_ago`, `updated_now`, `updated_minutes`, `updated_hours`, `updated_days`, `updated_never`, `compare`, `export`, `export_busy`, `export_saved`, `kpis`, `kpi_sales`, `kpi_orders`, `kpi_avg`, `kpi_refunds`, `money`, `delta_up`, `delta_down`, `delta_money_up`, `delta_money_down`, `delta_same`, `delta_none`, `refunds_line`, `not_built`, `not_built_long`, `hourly_title`, `hourly_meta`, `hourly_label`, `hourly_label_empty`, `hourly_error`, `top_title`, `top_all`, `top_sold`, `top_empty`, `channels_title`, `channels_meta`, `channels_line`, `channels_empty`, `stock_title`, `stock_plan`, `stock_left`, `stock_out_line`, `stock_none`, `stock_more`, `stock_error`, `shifts_title`, `shifts_roster`, `shifts_none_open`, `system_title`, `system_open`, `system_scheduler`, `system_backups`, `system_queue`, `system_failed`, `system_devices`, `system_error`, `own_title`, `own_body`, `own_open` |

Reworded in Amharic (or in both languages), to read again: `till.take_payment_aria`, `till.change_due`, `till.void_payment`, `kds.reject_line`, `stations.request_production_of`, `adminOrders.open_order`, `adminOrders.void_aria`, `catalog.intro`, `counts.admin_intro`, `adminShifts.running.open_count_named`, `adminShifts.notes.show_named`, `adminShifts.notes.hide_named`, `adminPayments.reconciliation.drill`.

**The API's messages (`apps/api/lang/am/catalog.php`): 8 new**, `catalog.image.not_a_product`, `not_an_image`, `unsupported_type`, `too_large`, `crop_invalid`, `too_small`, `unavailable` and `processing_failed`.

## Open questions and the defaults taken (plan 10.2)

| # | Question | Default taken, as built |
|---|---|---|
| Q1 | A "Staff code" sign-in tab | Not built: sign-in keeps phone and password; the spec's keypad (72 px keys, dots) is the pad's lock screen (6.3a). Code-only sign-in would be its own step with an ADR. **Ramin's call.** |
| Q2 | "Refunds" in the sidebar | Left out: refunds live on the order record and the till; a list needs an API read. **Ramin's call.** |
| Q3 | The branch switcher | Not shown at all, not even the name: no endpoint every role may read names the branch. Multi-branch stays after go-live. **Ramin's call.** |
| Q4 | The demo and login photos and their licences | Supplied by the coordinator: 29 demo photos (source pages and licence names in `manifest.json`, Unsplash and Pexels) and the login photo (`apps/web/public/images/LICENSES.json`). The tests check that each has a source and a licence name, not what the licence allows: that the licences meet the plan's rule (free to copy, change and redistribute without attribution) is **Ramin's to confirm**. |
| Q5 | The production card's progress bar | Not drawn: no batch payload carries a planned duration (`production_batches` has no such column); the card says the minutes so far. |
| Q6 | The till's quick cash keys | 300, 500, 1,000 (each disabled below the amount) and "Exact amount", filling Cash received; no setting. |
| Q7 | Thumbs on the till, production, Today and the admin lists | Joined in the web from `GET /items?kind=product` through `useProductImages`; no change to Orders, Production or Analytics payloads and no new contract. |
| Q8 | The route path | `/api/v1/items/{item}/image`, beside the other item routes. |
| Q9 | How `--force` knows the demo photos | `item_images.origin` (`upload` or `demo`). |
| Q10 | What `width`, `height` and `bytes` mean | The large rendition's size (the `srcSet` needs it); the three files together (the System page sums the live photos, a shared one once). |
| Q11 | A photo on an ingredient | Refused, 422 `catalog.image.not_a_product`; a `DELETE` on an ingredient answers 200 and writes nothing. |
| Q12 | HEIC photos from phones | Not accepted. The photo card checks the type first (JPEG, PNG or WebP, by the file's name when the system gives none) and refuses another in the server's own words (`unsupported_type`), before any upload; the plan expected the browser's downscale to convert what it could decode. |
| Q13 | A pad card's name in `am` | The Amharic name only; English beside Amharic only where a screen already shows both. |
| Q14 | New strings in Amharic | Written with each step, strict parity; listed above for the reviewer. |
| Q15 | User photos | Initials only. |
| Q16 | A customer-facing menu | Not in Phase 6; the large rendition is there for it. |
| Q17 | Photos on the KDS | None. |
| Q18 | How the look is reviewed | By a person: the coordinator from the `screens` artifact before each merge, and Ramin on the live URL after each deploy; no golden screenshots. |
| Q19 | How long removed photos' files stay | 30 days, then the prune, unless any row naming the sha was removed inside the window or is live. |

## Specs that changed (the selector rule, plan 6.0.2)

Each change is in the commit of its screen, with the reason in the step's As built note and PR:

- **6.3a**: the table buttons behind "Change the table or the order type" and the "Tables" dialog (`chooseTable`); "My orders" behind its
  bar button and dialog (`openMyOrders`, `closeMyOrders`); the cart's total "ETB 330.00".
- **6.3b**: Void order and "Void a payment of order N" from the waiting card to the sheet (a card is one control); the digit buttons
  replaced by `getByLabel("Cash received").fill(...)`; the shift's menu opened first (`openShiftBar`); the drawer's figure opened from its
  button.
- **6.3c**: `p3-opening-prefill` opens the shift's menu before "Close shift".
- **6.4a**: h1 "Admin console" became "Today"; the language links and "Dates" behind the account menu (`openAccountMenu`); the console's
  link on the Amharic catalog became the "Today" link; the new item and categories form in the "New item" drawer; one kind at a time in
  the catalog list; the list's "Back to stock" column removed (the product page still checks both settings); the region "Stations and
  shifts" became Today's "Shifts".
- **6.4b**: `p2 stockout-catalog-planning` presses "Recipe and cost" and reads the regions "Price and cost", "Publish a new version",
  "Scaled preview", "Compare costs" and the table "Version history" inside that dialog (the board draws the page without the recipe);
  `p4 pay-refund` presses the page's "Save changes" and reads the page's status "Saved." instead of the form's own button and status (the
  board saves the page from its title row; the form "Refund settings" and its checkboxes are as they were).
- **6.4c and 6.4d**: none.
- **6.5**: `p2-purchase-transfer`'s fixture (`e2e/support/inventory.ts`) reads `after.onHandText` "20,000 g", `rule.reorderText` "50,000 g" and
  `ask.text` "5,000 g", because the admin's stock screens now group thousands; `e2e-p2` was green on them at `213c6a8`.
- **phase-6/shift-strip**: the panel no longer opens by itself, so the five places that read a panel it had opened now call `openShiftBar`
  after the page load. No name, role or selector changed: `p3 handover.spec.ts` before "Start shift" on the kitchen display, before "Start
  shift" and before "Show handover" on the till; `p3 opening-prefill.spec.ts` before "Open the count" and before "Start shift" on the
  production board. `handover-shift-bar.spec.ts` already opened it through the helper.

## Deviations from the plan and assumptions taken

The As built notes list them step by step. The ones that change what the plan's text says:

- **Design fidelity** (Ramin, 2026-11-03): after the first screens went live, a screen step was done only when its screen looked like its
  board, region by region; screens were rebuilt from the boards, and controls the boards do not show moved behind one-step controls, with
  their specs (ADR 0023's note). The plan's "restyle on the primitives" for 6.4c and 6.4d became the same board-by-board rebuild.
- **One station top bar** (6.3a): every station screen names itself in the shell's bar (`useStationHeader`) instead of drawing its own
  header under 6.2b's bar; the admin console has no top bar at all (6.4a).
- **Kitchen night** is the night tokens plus a scoped remap of the scales inside `kitchen-night` (6.3b), not only components on `night-*`
  classes.
- **`ProductPhotoPipeline`'s eighth key** `processing_failed` (6.1a); `DELETE` on an ingredient answers 200 (6.1a).
- **The prune** keeps a photo while any row naming it was removed inside the window, not only while a live row has it (6.1b).
- **The demo photos' code** lives beside `SeedDemoCommand` (`App\Console\Support\DemoProductImages`), outside the modules, because the demo
  spans them (6.1c).
- **Today** reads the overview's top sellers and channel shares instead of `/analytics/items` and `/analytics/channels` (6.4a).
- **The product page** saves both of its cards with one "Save changes" (6.4b); the recipe moved behind "Recipe and cost".
- **The `gate:p6` seed case** seeds every phase in the test (`SEED_PHASE` unset, as `e2e-p6` seeds), rather than reading a database the job
  seeded first as `gate-p4` does: the products come from Phases 0 and 2, and the test needs no second database.
- **`scripts/gate_check.py`** finds its Pest runner only when it runs tests (6.5).
- **`mod-shifts` has 30 minutes**, not the reusable job's 20: it took 18 m 16 s at `213c6a8` (6.5).
- **`p6-a11y` grew past section 7's list** with the admin pass and the names' logic spec (6.5, the coordinator's addition).

## Before the claim

`python scripts/gate_check.py --mode done --phase 6 --no-tests --no-e2e` at `006a2c7` (this branch, every Phase 6 pull request merged):

```
== gate_check: done phase 6
  [SKIP] gate:p6 green                                pest --group=gate:p6 not run (--no-tests/--ci)
  [SKIP] gate:p0 still green                          pest --group=gate:p0 not run (--no-tests/--ci)
  [SKIP] gate:p1 still green                          pest --group=gate:p1 not run (--no-tests/--ci)
  [SKIP] gate:p2 still green                          pest --group=gate:p2 not run (--no-tests/--ci)
  [SKIP] gate:p3 still green                          pest --group=gate:p3 not run (--no-tests/--ci)
  [SKIP] gate:p4 still green                          pest --group=gate:p4 not run (--no-tests/--ci)
  [SKIP] gate:p5 still green                          pest --group=gate:p5 not run (--no-tests/--ci)
  [SKIP] arch,invariants green                        pest --group=arch,invariants not run (--no-tests/--ci)
  [SKIP] playwright projects                          p6-product-photo, p6-a11y (trusted to CI / skipped)
  [PASS] ADR 0022-product-photos-storage-and-serving  present
  [PASS] ADR 0023-design-system-and-tokens            present
  [PASS] gate report                                  docs/phases/phase-6-report.md
  [PASS] openapi.json present                         docs/openapi.json
  [PASS] ERD covers tables                            all listed
  [PASS] no phase 6 markers                           0 found
  [PASS] no ->skip( in phase module tests             0 found
  [SKIP] phase claimed done                           status=in_progress: run phase_status.py claim-done 6 after this passes
== result: PASS (0 failed, 0 warnings, 17 checks)
```

(The marker row is respelled here: the gate greps `docs/` for the marker's literal spelling, so printing it would fail the row.) The SKIP rows are the tests and projects that `gate-p6` proves in CI through its needs and its own `gate:p6` step. The last row stays SKIP
until the claim.

## After the claim: the add page and Tables

Ramin, 2026-11-09, with screenshots: the "New item" drawer was too cramped to add a product or an ingredient, and there was no place to
add a dining table. He chose a page of its own for the first and "admin and manager" for the second. Two follow-ups, built side by side:

- **Pull request #125, the new item page** (`/admin/catalog/new/?kind=product|ingredient`): the kind and the fulfilment as choice cards,
  the names, category and unit in two columns, an optional price saved after the item, "More options" for the SKU and (products only)
  the refund pair, a sticky footer; categories moved to a "Categories" drawer on the catalog. No API change.
- **Pull request #124, Admin > Tables**: managers hold `tables.manage` as well as admins (migration
  `2026_11_14_100000_grant_tables_manage_to_manager`, with `PermissionRegistry::permissionsFor($role, $asOf)` so the October grant
  migration stays what ran on live), `GET /dining-tables/manage` without the station device check, the Tables screen under Sell with
  Add, Add several, Edit and Switch off, and the pad's empty grid pointing there.

Both change `apps/`, which the strict gate freezes after `done_commit`. #124's branch was merged into #125's so both reach `main`
under one restated claim: `phase_status.py claim-done 6` on 2026-11-10 at `b717b75` (the last code commit of the combined branch: the merge, then a test-only fix to the captures' wait for animations),
after `gate_check.py --mode done --phase 6 --no-tests --no-e2e` passed 20 of 20 checks (the test rows run in `gate-p6` on CI). The tag
`phase-6-complete` stays on `2f6bbd9`, the first claim, as Phase 5's did after pull request #106.

The combined branch's run 42727928906 (head `643ec12`) passed all 40 jobs; `main` was fast-forwarded to it, and `main`'s run
42739984891 passed with the strict `gate-p6` green (now `gate_run_url`). Deploy 42749665184: 42 of 42 `@live`, health ok, 107 migrations.

Restated again at `f1778cf` (pull request #128, test-only): two checks that failed by chance (the short-code reset's audit search, the
gate:p4 window across Addis midnight) were fixed under `apps/api/tests`, which the strict gate also freezes.

**The recipe on the new item page** (Ramin, 2026-11-10: a product such as a chicken sandwich needs its ingredients and how much of each
while it is added). The page now carries the recipe of a product that is made, with the product page's own lines editor: required
made to order (without one the product could never be sold), optional made in batches, absent for bought in and ingredients; it is
saved as version 1 after the item and the price, and a refused recipe opens the product page's drawer on it. Web only: the stock gating
and the consumption it relies on already exist and stay proven by `SendOrderTest` (shortfall), `ReadyLineTest` (consumption per
ingredient), `CreateOrderTest` (no recipe) and `MenuEndpointTest` (unavailable when short). Pull request #129 carries #128's two test
fixes as well (merged into its branch), so one restated claim and one run cover both: claim restated at `bd40cba` (the merge commit, the last that changes `apps/`); the tag stays.

The branch's run 42766291246 (head `4dc43d8`) passed all 40 jobs; `main` was fast-forwarded to it, and `main`'s run 42775801661
passed with the strict `gate-p6` green (now `gate_run_url`). Deploy 42788256793: 43 of 43 `@live` (the new recipe test among them),
health ok, 107 migrations.

**The recipe editor's layout** (Ramin, 2026-11-10, a screenshot of the "Recipe and cost" drawer: the ingredient line squeezed six
controls into one row, the unit cut to "k", every label wrapped, and the same on a phone). The recipe lines and the steps are now laid out by
the room the form has (a container query), not by the window: a table with its column names once where there is room, a small card per
line in the drawer and on a phone, a trash icon, a "%" inside the waste, and each control still named by its line for readers and tests.
The drawer's yield reads "This recipe makes [1] [pcs]", a product with no recipe yet shows a callout saying what that means, and "Set the
price" under "No price set" closes the drawer onto the price field. Web only. Claim restated at `069b6c0`; the tag stays on `2f6bbd9`.

The recipe editor laid out by its room (pull request #130, Ramin 2026-11-10: the drawer's lines were squeezed and the unit cut off):
claim restated at `069b6c0`. `main`'s run 42811697524 passed with the strict `gate-p6` green (now `gate_run_url`). Deploy 42825765745:
42 of 43 `@live`; `admin-smoke` "admin creates an ingredient and a product" ran out of its 60 s test time (57 to 58 s on the two
deploys before, the page had switched to Amharic while the catalog was still loading); the next pull request gives it more time.

**The bakery's colours and its own name and logo** (Ramin, 2026-11-10: "take the color branding" from the bakery's logo, red and charcoal;
decided: red accents with charcoal buttons, and the name and logo set on the live site so this public repository never holds them). The
brand scale is the logo's red (the mark, the current place, a chosen card, links, the focus ring, "New"); primary and dark buttons, ticked
checkboxes, a focused input's border and the charts are charcoal `ink`; the old teal became `positive`, a good or "on" state (open, ready,
done, confirmed, locked, active, a switch that is on), so red never means "done". The kitchen night keeps its teal. Admin > System gains a
Brand card (branding.manage, the admin's, through the grant-only migration `2026_11_15_100000`): the business name in both languages and a
logo kept whole on a white 256 px square (`brand_profiles`, one row per branch; PUT /brand, POST and DELETE /brand/logo, idempotent and
audited; GET /me carries `brand`; the file is public at /api/v1/media/brand/{sha}.{ext}, content-addressed and immutable like a product
photo's). The sidebar, the station bar, the sign-in screen (from the brand this device last saw) and the browser's title show them; until
the admin sets them, the app's own name and mark. The same pull request gives `admin-smoke`'s catalog flow `test.slow()` (above).
Claim restated at `671dbd2` (the merge of `main` after the fix that keeps the title from looping and the Amharic hint free of Latin words); the tag stays on `2f6bbd9`. `main`'s run 42876523051 passed
with the strict `gate-p6` green (now `gate_run_url`). Deploy 42891609052: 42 of 43 `@live` and 1 flaky (`p4-dashboards` "after a rebuild of
today" passed on its retry); `admin-smoke` passed inside its new time.

**The Ethiopian clock** (Ramin, 2026-11-10: the time must always be Ethiopian, the day's hours 1 to 12 and then the night's 1 to 12, shown
professionally, with an admin option for the international 12-hour or 24-hour time; decided: four parts of the day). Every time of day the
app shows goes through `lib/clock.ts`: the hour is ((h + 6) mod 12), 12 for 0, with ጠዋት 06:00-11:59, ከሰዓት 12:00-17:59, ማታ
18:00-23:59 and ሌሊት 00:00-05:59, so 07:50 reads "1:50 ጠዋት" ("1:50 morning"), always on the bakery's wall clock (the inventory pages
read the browser's zone before, and so did the bell's and the production board's dates). The shift pages, the bar, the KDS wall clock, the
payments, the audit log, the order timeline, the void dialog, the inventory pages and the charts' hour ticks ("12" with "ጠዋት" under it,
then "1", "2", ...) follow it; durations ("5:07", "4 d") stay as they were. Admin > System gains a Time card (branding.manage): how the
clock reads, with examples across the day, and "Also show international time: Off / 12-hour / 24-hour" (`brand_profiles.clock_also`,
migration `2026_11_16_100000`, PUT /brand/clock, idempotent and audited `identity.brand.clock`, GET /me `brand.clock_also`), which adds
"· 4:10 PM" or "· 16:10" for everyone. Shift templates are picked on that clock (the hour listed from sunrise, "12 morning" to "11 night",
and the minutes in fives; the API keeps "HH:MM"). The API prints the same words through `Shared\Time\EthiopianClock` on the receipts
(HTML, PDF and the printer's raster, whose goldens were drawn again), the report PDFs and the weekly PDF (Identity's `ClockPreference`
gives them the admin's choice; `ModuleBoundariesTest` lets Analytics read it); the CSV and XLSX exports keep the 24-hour stamp and gain an
Ethiopian time column (`received_at_ethiopian`, `at_ethiopian`). Tests: `screens-clock-logic` (every minute of the day, the boundaries, the
way back), Pest `EthiopianClockTest`, the clock endpoint in `BrandProfileTest`, the receipt and export cases; captures of System > Time
(off and with the 12-hour clock), the template picker and the Shifts overview in Amharic, at 1440 and 390.
The same pull request makes a table card's scroll box hold its visually hidden header labels: the Templates page scrolled sideways at
390 px because the Actions column's hidden label was placed by the page (757 px), which any table card with one could do on a phone.
Claim restated at `a4912c8` (after the merge of `main` and the fixes to the audit dictionary test, the dashboards' read check, that scroll
box and the Amharic 12-hour label); the tag stays on `2f6bbd9`. `main`'s run 42939073294 passed with the strict `gate-p6` green.
Deploy 42949734513: 42 of 43 `@live`; `p5-device` ops-live failed on "the last good backup is younger than 26 hours": the 02:30 backup of
2026-11-11 never started (no `ops_runs` row). The cron line's random sleep of up to 59 s plus PHP's start could begin `schedule:run` in
the next minute, and a `dailyAt` task is due only in its own minute. With Ramin's OK (2026-11-11) one backup was run by hand (backup 10,
ok) and the sleep removed from the scheduler's cron line (`docs/runbook/server.md`); the other sites' lines are untouched.

A choice is charcoal, never red (Ramin, 2026-11-10, of the till's chosen pay method: "red looks like an error"): the chosen pay
method, the chosen kind card and its tick, the opened order and request cards, the till's chosen order, the ticked pills and filters, the
pressed admin segments and the open or linked row are drawn in `ink` (`ink-50` or `ink-100` with `ink-900`); red keeps the mark, the
current sidebar item and section tab, links, the focus ring and "New" (fresh-counter.md 1.2). The same pull request keeps the till's pay
sheet inside itself on a 390 px phone: the row's fieldset took its method grid's widest content as its least width, so the right column and
the amount ran past the sheet's edge (`min-w-0` on the fieldset and the Amount line, and a long method name wraps). Web only; the till's captures gain a method chosen at 1440
(en) and 390 (en and am), and at 390 they assert nothing in the sheet scrolls sideways and every method card and field ends inside it.
Claim restated at `ff250f4` (the merge of `main` after the Ethiopian clock: the Time card's segment and the template form's day pills are charcoal too); the tag stays on `2f6bbd9`. `main`'s run 42963369960 passed with the strict `gate-p6` green
(now `gate_run_url`). Deploy 42973956276: 43 of 43 `@live`.

**The production board redrawn** (Ramin, 2026-11-10: "the production board design is too basic"). A summary strip over the columns
(each column's count with its icon; the urgent requests waiting and the batches in the oven for more than a day in amber), the station
filter as a segmented control up to five stations, each column under a tinted head with its icon, its step and a line saying what
happens there, and an empty column saying what lands in it. The cards have a status edge, an 80 px photo, a 28 px quantity, priority,
reason and due chips (the due time in Ethiopian time), "Baking for 1 h 05" while in the oven, "Made 78 of 80 asked" while the batch waits
for its overseer, and one full-width charcoal action. A batch in the oven for a day or more says "Started 6 days ago" and asks for it to
be finished and counted (a started batch is finished or sent back, never cancelled: `production.request.in_progress`). On a phone the
columns are tabs with their counts, one column at a time. The e2e demo finishes the admin's batch left in the oven over a day before it
starts a new one, so the board never shows the same batch run after run; the stale card in the captures is drawn from an aged copy of the
board's answer. `lib/productionBoard.ts` (ages, the stale rule, the summary) has its logic spec (`screens-production-logic`). Web only. Claim restated at `3a8afae` (the merge of `main` after the chosen states in charcoal); the tag stays on `2f6bbd9`. `main`'s run 42978474299 passed with the strict `gate-p6` green. Deploy 42989655884: 43 of 43 `@live`.

**The screens explain themselves** (Ramin, 2026-11-10: shifts are hard to understand, why someone must wait, what "Ad hoc" and "Review"
mean; anything confusing must say what it does and how, "Days not built" included). Two primitives in `ui.tsx`: `HelpTip`, a "?" in a 44 px
button that opens a card under it (a disclosure: `aria-expanded`, a named note, Esc and a tap elsewhere close it, kept 16 px inside the
window), and `HowItWorks`, numbered steps that fold away and stay folded in that browser; `PageHeader` takes a `help`. The Shifts overview
opens with "How shifts work" (start, opening count, open, close, closing count, co-sign, approve, locked, and why a place waits); each
running shift says what it waits for and who can act, from the approval queue the page now reads once (`lib/waiting.ts`: a co-signature
first, naming who counted as the one who cannot sign, then an approval, then the status); a shift closing for over a day gets an amber
"Closing for N days" with its "?"; "Ad hoc" reads "Unscheduled" (ያልታቀደ) with a "?". The queue's chips carry a "?", each row a "why
waiting" line, and its button reads "Review and co-sign" or "Review and approve"; the review page says what happens when you co-sign or
approve. Templates, Roster, History, Handover notes, Replay and Variance reasons have a "?" by their title; the setup check says what goes
wrong until each fix is made. Analytics: today alone is a calm blue line (its figures catch up within minutes), past days are "Not
calculated yet" with a "?" that holds the rebuild's explanation and the 7-day sentence. Web only, en and am. Tests:
`screens-waiting-logic` (every status, the queue's order, a counter without a name, the days closing), captures of the overview, the open
"?", the review page and analytics at 1440 and 390 in en and am with axe and no sideways scroll; `dashboards-live` reads the new heading.
The first CI runs caught the "?" card keeping the place it measured at 1440 px after the window shrank to 390, and in Amharic after the
row reflowed (it now follows the page on every frame while it is open, writing only when its place changes), the p3 flows' old "Review count" and setup-check words, and the capture's own clean-up, which now co-signs and then approves only
what still waits (`resolvePendingCounts` approves every row it co-signed, which a count that differs in nothing refuses; the shared helper
stays as it is, because the production strip's capture relies on where it leaves the cake room). Claim restated at `965d9bc` (after the
merge of `main` after the chosen states in charcoal and the production board redrawn, whose captures follow this one's in
`screens.spec.ts`); the tag stays on `2f6bbd9`. `main`'s run 42992589637 passed with the strict `gate-p6` green
(now `gate_run_url`). Deploy 43005505605: 43 of 43 `@live`.

**The explanations trimmed, and a "?" on the board's columns** (Ramin, 2026-11-11). An open shift with nothing waiting is the normal
course of a day, so the overview no longer writes "Open: sales and stock moves are recorded on this shift..." under each one (with four
open shifts the line only repeated itself): `shiftWait` returns null for it and its key is gone; the waiting lines (opening count, closing
count, co-signature, approval, "Closing for N days") are unchanged. Each production column's head has a "?" beside its heading, outside
the `h2` so the heading keeps the column's name: who acts there and what moves a card on (a station without an overseer goes straight
from the oven to Done today, as `FinishBatch` does). Web only, en and am. The captures open the Pending confirmation "?" at 1440 and in
the phone's To check tab, scroll it into view, check its card ends 16 px inside the window, and run axe with it open; the explain
captures scroll the open co-sign "?" into view at each size (at 390 it had been below the fold). The `@live` suite's shifts on the live
E2E branch were looked at and left as they are: each run's handover flows close and lock the shifts the run before left open and the
fixtures open the station's shift again (`e2e/support/shifts.ts`), so the stations end as they were found, one open shift each, and
closing them at the end of a run would mean closing counts on live through `resolvePendingCounts`, which approves whatever waits at the
station, counts the run did not make included. The first CI run caught the "?" card swinging from frame to frame instead of
settling (the loop wrote its transform and React wrote it again a frame late from a state; the loop is now the only writer), seen on
analytics in Amharic where the not-calculated notice's "?" opened at 1440 stood past the edge at 390; the capture now waits for that
notice. Its second and third runs failed in no test: every e2e job stopped in `playwright install-deps`, whose `apt-get update` could
not resolve the runner's Ubuntu mirror. `scripts/ci/playwright-browsers.sh` now makes Chromium ready in `ci.yml`, `e2e.yml` and
`deploy.yml`: the browser comes from Playwright's own download (cached as before), one launch shows whether the runner's image already
has its libraries, and apt runs only when it does not, retried, with `archive.ubuntu.com` as a second mirror. Claim restated at
`e778aa6`; the tag stays on `2f6bbd9`. `main`'s run 43069114796 passed with the strict `gate-p6` green (now `gate_run_url`), every e2e job's
Chromium starting without apt. Deploy 43082438918: 43 of 43 `@live`.

On the live Demo Bakery, with Ramin's approval (2026-11-11), the five shifts left running since 23 October to 5 November by earlier
testing were closed through the app's own actions as the admin (a shift that has opened cannot be cancelled): Bar, Kitchen and Till
locked, their closing counts accepted at the expected figures (the Till's drawer declared at its expected 1,735.00 ETB cash and 730.00
Telebirr, no float left), no stock movement written; Bakery's closing count and Cake room's October opening count wait for a
co-signature by someone other than the admin, and Cake room's closing count is prepared behind it. Each shift carries a handover note
saying its counts were accepted at the expected figures and nobody counted.

**Main reuses the pull request's run** (Ramin, 2026-11-11: "no more long waiting time"; a change took about four hours from push to
live, the pull request's checks and then `main`'s full run again). Every pull request now runs the full graph and its `changes` job
uploads the artifact `ci-full-run`; a pull request is merged by fast-forwarding `main` to its head, so a push to `main` asks the Actions
API (`changes` holds `actions: read`) for a successful full `pull_request` run of this repository on the same SHA and, when there is
one, selects no job: the test jobs skip, the gates run `--check-needs` and `gate_check` only, the run passes in minutes and the deploy
starts (`deploy.yml` builds its own release and reads no artifact of the ci run, so nothing else changes). A push that changes only
`docs/` runs `invariants` and the checks of the generated files it touches; any other push, a manual run, or any doubt (no token, the
API unreachable) runs everything. `scripts/ci_affected.py` (`pick_reusable`, `docs_only_jobs`, `push_result`) has its tests in
`scripts/tests/test_ci_affected.py`; the skill's copy of the script, `assets/ci/ci.yml` and `references/ci-cd.md` say the same. When
`main` reused a run, `set-run-url` records the pull request run that ran the tests.

The same pull request makes the full run itself short. Run 43069114796 took 84 minutes, nearly all of it one chain that copied the
module graph (api-arch, identity, catalog, inventory 22 minutes, orders, payments, shifts, analytics, the last e2e projects, then
gate-p4 8, gate-p5 and gate-p6 one after another). Now every test job needs only what it consumes (an e2e project `web-build` and
`docker-build`, a stack job `docker-build`, `web-errors` `web-build`; module and static jobs nothing but `changes` and `status`), so
they start together; each `gate-pN` needs every job of its phase and of the phases below (exactly the closure the chain reached) and no
other gate, so the verdict is the one the chain gave and the gates run side by side in about a minute each. The gates' Pest groups
(`gate:p4` on 90 seeded days, `gate:p5`, `gate:p6`) moved into `pest-gate-p4` .. `pest-gate-p6`, stack jobs beside the others that
the gate needs; `gate_check`'s checklist `self` accepts the group there when the gate needs that job. `mod-inventory` runs as three
Pest shards (`--shard=N/3`, `module-tests.yml` input `shard`). The manifest's `ci.*_jobs` are ci.yml's graph again, and
`test_ci_affected.py` checks it: no test job needs a module job, no gate needs a gate, each gate covers the one below, a gate's Pest
group lives in its Pest job, inventory runs in three shards, the manifest names ci.yml's needs. The first flat run (43109725167)
finished its jobs 17 minutes after the first started (31 minutes with the queue during GitHub's incident; the longest jobs perf-dashboards
15.4 minutes after docker-build, mod-shifts 15.2, perf-load 14.6, pest-gate-p4 13.6, the inventory shards about 12, every gate under a
minute) and failed only in gate-p5's checklist, on an Actions API answer cut off by the incident (`http.client.IncompleteRead`, a
traceback): `gate_check`'s `api_get` now asks again twice and then reports the API's failure as a FAIL row. The next run failed
the checklist's `gates-green` ("gate-p4: not a need of gate-p5"): a lower gate named in an item now counts when the gate needs every
job that gate needs (`gate_check` `ci_jobs`, with its test), and the item's note says so. Claim restated at `9c0e403`; the tag stays on
`2f6bbd9`.

**The board moved by dragging, and requests that wait too long** (Ramin, 2026-11-11, with a screenshot of the live board: "we have two
menus on top of each other", "how can a card move from Requested to In progress to Pending confirmation to Done today", "if a request stays
in Requested for a long time what happens", "can we move a card from one state to the other and its status updates by itself"). The
summary strip is gone: each step is named once, in its column head, which also carries what needs a look in amber (the requests waiting
too long, else the urgent ones; the batches in the oven over a day). A card the viewer can move is dragged to its next column with
`@dnd-kit/core` 6.3.1 (a mouse after 8 px, a 250 ms press on a tablet, or its grip with Space and the left and right arrows, a whole column
per press; on a phone onto the column's tab), and the drop makes the same write as the card's button: Requested to In progress accepts and
starts it, In progress to Pending confirmation opens the Done form (to Done today instead at a station that needs no overseer, where
FinishBatch puts the batch straight there; the other of the two columns is dimmed with its reason), Pending confirmation to Done today confirms it, Pending
confirmation to In progress opens Send back. While a card is dragged, a column it cannot go to is dimmed and says why (one step at a time,
never back to Requested once started, only the baker who accepted or started it, an overseer or a manager and never the one who made it:
`lib/productionBoard.ts` `dropMove`, mirroring AcceptRequest, StartBatch, FinishBatch, ConfirmBatch and SendBackBatch); the card moves at
once and goes back with the server's reason if the write is refused, and the board reads itself again after every move. A card the viewer
has no button on says who moves it next ("Abebe Girma, who accepted it, starts it", "An overseer or a manager confirms it, not Dawit
Bekele, who made it"). A request nobody has started shows how long it has waited ("Waiting 25 min", "2 h 10"), an amber "Waiting too long"
past 120 minutes (30 when urgent) and a red "Late by" with a clock past its due time. API: a planner can take an accepted request nobody
started back from its baker and give it to another (`AssignRequest`, `accepted -> requested` with the new baker named and the acceptance
cleared, audited `production_request.reassign`, ProductionAssigned announced; the request card lists the people who can make it, `bakers`,
for a planner only), and `production:overdue` (every 15 minutes) raises ProductionOverdue for each request nobody started that waited past
`production.waiting_too_long_minutes` (120; `urgent_minutes` 30) or its due time, which Notifications tells the station's planners once
per request (type `production_overdue`, gated `production_overdue:{request_id}`; the inbox's CHECK widened by
`2026_11_17_100000`). Tests: Pest for the reassign (the transition table, the audit row, replay, the repeat, refused once started, the new
baker accepts), the baker list, the overdue rule (the limits, urgent, late, never once started, every branch with its own) and the command
with its notice (the planners, once however often it runs, its text in both languages, scheduled every fifteen minutes);
`screens-production-logic` for the waits, every drop and every next mover; `screens-board-drag` on the CI stack: the baker drags a new
request to the oven (accepted and started), drags the batch with the columns captured mid-drag, drops it on Pending confirmation and sends
the Done form, the overseer moves it to Done today with the keyboard and the baker's board follows by itself; captures at 1440 and 390 in
en and am with axe and no sideways scroll. The live deploy of the flat CI (2026-11-11) failed `p2-stockout-production`: the live E2E branch held 107 requested and 97 in progress
requests from earlier runs, and the board answer (`view=board&limit=200`) sorted them and kept 200, so the newest request never showed.
The board view now answers every open request and every one done today whatever `limit` says (the list view keeps its page size), up to
a safety cap of 1000 (`RequestBoard::BOARD_CAP`); a column holding fewer cards than the branch's true count says "Showing n of m" (Pest:
250 open requests, the newest among them). The `@live` specs that make production work (both `p2-stockout-production` tests and the
planner test of `stockout-catalog-planning`) now leave the board as they found it, in a `finally`, through the API and only for their own
run's product (`leaveProductionAsFound`: cancel what is requested or accepted, finish what is in the oven as its baker, confirm what waits
by someone other than its maker; anything that cannot be settled is logged, not forced). The 107 and 97 already on live are left as they
are; they no longer hide anything. The first runs caught the arrow keys not moving a lifted card: the lifted card is narrower than a column, so its centre lies left of its own column's and "the next column to the right" was its own; the jump now steps from the column the card is over, measuring the targets when the key is pressed (reproduced and checked on a local page before the push; the test waits for the grip to be pressed, then for the card to be over Done today, as a keyboard user hears it). After midnight the analytics "?" (shown once today is not calculated) ended 400 px off a phone's window: the card's place was worked out from its own shifted box minus the last shift, which drifted; it is now worked out from its wrapper, which does not move, and its layout width. Claim restated at `e8d293a` (after the merge of `main` with the flat CI); the tag stays on `2f6bbd9`. The pull request's full run 43131829852 passed (its `perf-dashboards` job once over budget on an endpoint this change does not touch, 1354 ms against 1000, green on its re-run); `main`'s run 43135745352 reused it and passed in under a minute (now `gate_run_url` points at the run that tested the commit). Deploy 43135790193: 43 of 43 `@live`.

The flat CI's first `main` push (`3e16c6c`) reused its pull request's run 43117097547 in 33 s and deployed at once (deploy 43119486775); its `@live` had 2 failures and 1 flaky test, both in `p2-stockout-production`: the live E2E branch held 107 requested and 97 in-progress requests left by earlier runs, and the board's 200-row page hid the run's new request. The board fix and the specs' clean-up above are the answer; the next deploy's `@live` passed.

**phase-6/demo-logins (TEMPORARY, ADR 0025; Ramin, 2026-11-12).** Ramin asked for a demo account for each role on the sign-in page, and
chose one-click buttons for every role, admin included, for now. Under the sign-in form, a "Demo accounts · Temporary" section holds one
button per role of the demo bakery (Dawit, admin; Meron, manager; Selam, cashier; Yonas, waiter; Biniam, chef; Tigist, barista; Hirut,
cake baker; Abebe, bread baker): a tap signs that person in through `Authenticate`, as `POST /login` does (same answer, same `auth.login`
audit row, marked `via: demo_button`), and lands where their sign-in lands. It sits behind `BAKERY_DEMO_LOGIN`, off by default: off,
`GET /demo-logins` and `POST /demo-login` answer 404 and the page shows nothing new. Only the demo branch (`settings.demo`) and its listed
people are reachable, the list carries no phone number, and both routes are throttled. `DemoLoginTest` pins the switch, the list, a
sign-in per role, the refusals (unknown role, switched off, role taken away, the pad's account, another branch, a branch no longer marked
demo), the throttle and the seeder's people; e2e-p6 runs its stack with the switch on (`e2e.yml` input `demo_login`), signs the admin in
with one tap and captures the page at 1440 and 390 in both languages under axe; the `@live` check passes with the switch on or off.
While it is on, anyone who opens the site can sign in as any demo person; the runbook has the line and how to turn it off. Claim restated
at `27a1542` (after the first run: the two routes classified as non-station routes, and the buttons named by their visible text for axe); the tag stays on `2f6bbd9`.

**The counting rules (phase-6/counting-rules, ADR 0026).** Ramin, 2026-11-12: "a setting page where the admin can turn on and off the double
count and the co-sign feature". Asked whether "double count" meant counting at both ends of a shift or the manager's approval, he answered
"both". Admin > System > Counting rules (`/admin/system/counting`, `shifts.manage`, the admin) has one card per rule, in the order a shift
meets them. Each card says what On and Off mean, has a "?", an "All stations" switch that reads "On at n of m stations" when mixed, and one
switch per station that runs shifts. A switch moves at once and goes back with the server's reason if refused. The page says how many counts
wait now and links to them, because a switch never releases a waiting count. The System page links to it with where each rule stands; People's
stations table says the counts' co-signature is set there now. API: `stations.count_opening` (default on), `count_cosign` (backfilled from
`requires_overseer`, which keeps meaning the production overseer only) and `count_approval` (default on), migration `2026_11_18_100000`;
`GET` and `PUT /counting-rules`. The PUT is one transaction over the named stations, locked in id order, with one audited
`station.counting_rules` per station that changes; it is idempotent and refuses another branch's station, the warehouse, a station named
twice or an entry that changes nothing. Behaviour:
- **Opening count off:** a start opens the shift at once, carried (`StartShift`), and the shift bar offers only "Start shift".
- **Co-sign off:** a handed-in count skips `awaiting_cosign` (`SubmitCount`).
- **Approval off:** a count that differs is approved by the rule at its submit or right after its co-signature (`CountApproval::byRule`).
  `ApproveCount` and the rule now share `Counts/CountApproval`, so the adjustments, the accepted reasons and the hash-chain lock are a
  manager's, with `decided_by_user_id` null, the audit row `count.approve_by_rule` and no VarianceDecided. When an adjustment would go
  below zero, or an item was deleted since, the count waits for a person (`count.approve_by_rule_skipped`).

`Replay` now reads whether a count waited for a co-signature from the count itself (co-signed, or still waiting), not from today's switch.
`GET /me` work stations and the shift and queue station blocks carry `counting_rules`. The e2e helper `resolvePendingCounts` approves only
what still waits after a co-signature. Tests:
- Pest `CountingRulesTest` (12): the list, several stations at once with one audit row each, all or none, admin only and idempotent, a
  carried start, co-sign on and off, approval by the rule at submit and after a co-signature (adjustment, lock, `HashChain::verify` and
  `verifyAll`, `LedgerOracle`), a waiting count left waiting, the rule skipped when stock moved, Replay by what the count did, and
  `requires_overseer` untouched.
- The co-sign tests now set `count_cosign`.
- `screens-counting-rules-logic` covers the page's arithmetic.
- `screens-counting-rules` runs on the CI stack: the admin switches the kitchen's opening count off on the page and its next shift opens
  carried with no count. It captures at 1440 and 390 in en and am, with axe and no sideways scroll, and puts the rules back.

The first full run (43228209370) caught two things. First, the two routes were missing from the station-route classification; they
are back office (`non_station_routes.php`). Second, the strip capture of the demo cake room settled the station as the admin, so the
admin closed and counted it, and then asked the admin to co-sign that same count, which is refused (`shifts.count.cosign_self`). It had
passed only because the old `resolvePendingCounts` threw earlier, in the count screen's clean-up, and left the cake room with no shift.
`settleStation` now takes who counts, and the capture has the cake baker count. Claim restated at `ee8de81` (after `main` brought the
demo sign-in, ADR 0025, so the counting rules are ADR 0026); the tag stays on `2f6bbd9`.

**phase-6/demo-login-switch (TEMPORARY, ADR 0025 amended; Ramin, 2026-11-12).** Turning the demo buttons on needed a line in the live
`.env` and a configuration refresh on the server; Ramin asked for a better way. The demo bakery's admin now switches them in **Admin >
System > Demo sign-in buttons** (a card marked "Temporary": one switch, what On means and who can then sign in, a link to the sign-in
page). The switch is `brand_profiles.demo_login` on the demo branch's row (migration `2026_11_19_100000`, default off), read by
`GET /brand/demo-login` and changed by `PUT /brand/demo-login {on}` (`branding.manage`, idempotent, audited `identity.brand.demo_login`
with before and after). Only the demo branch's admin holds it: another branch's admin sees no card and a PUT gets a bilingual 409
(`identity.demo_login.not_demo_branch`). `BAKERY_DEMO_LOGIN` is now only a kill switch: `false` keeps the buttons off whatever is saved
(the card then shows the switch off and disabled, with the reason); unset, the switch decides. The live `.env` needs nothing.
`DemoLoginSwitchTest` pins the default, on and off with the audit rows, the name and clock kept, the replay, the kill switch, another
branch's 409, the 403 of every other role and the boolean; `DemoLoginTest` now turns the buttons on through the switch and adds the kill
switch and another branch's switch. CI no longer sets the variable: the e2e-p6 spec switches the buttons on and off as the demo admin on
the System page, checks the sign-in page follows, captures the card at 1440 and 390 in both languages under axe, and leaves it off.
Claim restated at `da2708c`; the tag stays on `2f6bbd9`.

**Every role sees only what it opens (phase-6/role-navigation, ADR 0027; Ramin, 2026-11-12: "if the role doesn't have access to it,
it's pointless to show the option on the menu").**

Before this, the API refused what a role may not do, but the web offered it anyway. Seven admin sidebar sections were shown to every
role, and every list of screens showed all six to everyone (the sidebar's "Stations", the top bar's "Screens", the start page and the
sign-in footer). A few links inside pages checked another permission than their page's, or none. A waiter saw Till, Kitchen, Bar,
Production, Inventory, Planner, People and Shifts, and a bread baker saw the Pad, the Till and both displays. Each of those ended on
"Your account cannot open this page".

- **The access table.** `apps/web/src/lib/access.ts` `ROUTES` gives every page its guard's permission. The kitchen and bar displays also
  need the person to work at that station (`/me` `work_stations`, or `stations.all`).
- **Who reads it.** `canOpen` decides the admin sidebar (Analytics leads to My figures for `analytics.view_own`), its "Stations", the top
  bar's "Screens" menu (gone with fewer than two screens) and the start page (one screen: straight there). It also decides the section tabs
  of Inventory, Payments, Analytics and Shifts, the links inside pages (`CanLink`: Today's cards, System's devices link, the counting
  rules' links, the shifts overview, review and count links, the order record, the reconciliation drill) and the bell's lines.
- **The sign-in page** lists no screens.
- **Where a person lands.** After signing in, a person lands on their own screen (`homeOf`): the console for the admin and the manager,
  the till for a cashier, the pad for a waiter, their station's display for a chef or barista, and the production board for the bakers.
  `?next=` is followed only when the person opens it, and the sign-in waits for `/me`. A typed address the role does not open says so
  and offers "Go to my screen" (en/am `admin.go_home`).
- **What each role sees now.**

  | Role | Admin sidebar | Station screens |
  |---|---|---|
  | manager | Today, Orders, Payments, Tables, Catalog, Inventory, Planner, Shifts, Analytics, Audit log | all five |
  | cashier | Today, Orders, Payments, Catalog, Inventory, Shifts, Analytics | Pad, Till, Production |
  | waiter | Today, Orders, Catalog, Analytics | Pad |
  | chef / barista | Today, Catalog, Inventory, Shifts, Analytics | their own display, Production |
  | bakers | Today, Catalog, Inventory, Shifts, Analytics | Production |

- **Tests.**
  - `screens-role-navigation-logic.spec.ts` reads every `page.tsx` and fails when a page's guard and its rule disagree, a page has no rule,
    or a rule names no page. It reads the role matrix from `PermissionRegistry.php` and pins every role's screens, admin pages and landing.
  - `screens-role-navigation.spec.ts` (p6-a11y, CI stack) switches the demo buttons on, signs each of the eight roles in through its
    button, and checks the landing page, the sidebar, "Stations" and "Screens" lists, and that every listed page opens without the refusal
    or a 403. It captures the manager's, cashier's, waiter's and bread baker's sidebar at 1440 and as the 390 drawer in both languages
    under axe, and switches the buttons off again.
  - The `@live` sign-in check now asserts the page lists no screens.

No API or permission changed.
Claim restated at `abc298d` (after the crawl follows each person to their own language: the demo floor staff land in Amharic); the tag stays on `2f6bbd9`.

Live on 2026-11-12: #139 (demo sign-in, deploy 43227473645), #140 (counting rules, deploy 43239985767), #141 (the demo sign-in switch, deploy 43282792552) and #142 (navigation follows the page guards, deploy 43297237911), each with 44 of 44 `@live`; main reused each PR's full run. The gate run recorded is #142's PR run 43293686644.

**Asking for any stock, from the admin and from the stations (phase-6/stock-requests; Ramin, 2026-11-14: the kitchen display's stock strip
shows only 8 ingredients and there is no way to ask for anything else, and no way in the admin to start a transfer).**

- **One sheet, two ways in.** `RequestTransferSheet` keeps its fixed-item form for the strip's chip buttons and the production card's short
  recipe lines, and gains a picker (`pick`). The person searches for the item among every active item kept in stock, ingredients and
  products (a made-to-order product never is), in the page language. The items the source holds come first, each with what the source has
  available, and the chosen one says so ("Store has 10,000 g."). The source is the branch store unless the person chooses another place
  (never the cash drawer). The destination is either fixed by the caller or chosen among the places the person may ask into (their work
  stations' places, every place for `stations.all`), never the source. The quantity is a decimal string in the item's base unit
  (`isQuantityText`), the note optional. POST /transfers carries `from_location_id`, and the API's refusals show inline in the page language.
- **Where it opens.** Admin > Inventory > Transfers has "New transfer" in its title row for `transfers.request`, and the new row lands in
  Requested. The kitchen and bar displays have "Request stock" at the end of the stock strip, with the destination fixed to the station's own
  place. The strip itself stays at its 8 rows (`STRIP_ROWS`); the button reaches the items the station does not hold yet. The production
  board has "Request stock" among its top bar's buttons, with the destination the board's station's place (on "All stations", a choice among
  its production stations).
- **What did not change.** No endpoint, permission or page. The picker reads GET /items (`catalog.view`), GET /locations and GET
  /stock?location= (`inventory.view`, held by the same floor roles as `transfers.request`). A request still writes a `requested` row and moves
  nothing until someone at the source confirms it.
- **Tests.** `screens-stock-requests.spec.ts` (p6-a11y, CI stack):
  - the manager starts a transfer from the store to the bakery in Admin > Transfers and confirms it there, and the stock moves;
  - the chef asks for an ingredient the kitchen does not hold through the strip's "Request stock", and nothing moves before the confirm;
  - the bread baker's board fixes the bakery as the destination;
  - a waiter sees neither button.

  It captures the admin's and the kitchen's sheets at 1440 and 390 in English and Amharic under axe. The fixed-item flows keep their
  p2-purchase-transfer and production tests.
- **Two fixes the run asked for.**
  - axe found a sideways-scrolling table with nothing focusable in it (an empty Requested list at 390 px). `TableCard`'s scroll box now
    takes the keyboard focus, named by its caption, only while it scrolls sideways.
  - The 90-day demo history (pest-gate-p4, perf-dashboards) stopped on `production.product.not_producible`. On 2026-11-07, in the window
    ending 2026-11-13, the display case held 18 bread rolls against a need of 14 today and 2 tomorrow with a margin of 2. That is below the
    restock line (14 × 1.2 + 2 = 18.8), but the batch it computed was 14 + 2 + 2 − 18 = 0, and a request for 0 is refused.
    `DemoStock::decide` now asks for no batch when there is nothing to make. The production rules are unchanged. Main would have hit the
    same failure from that date on.

Claim restated at `7b665a1`; the tag stays on `2f6bbd9`.

**The nightly backup under the shared host's statement limit (phase-6/backup-fix; ADR 0028).** `backup:run` failed on 2026-11-13 and
2026-11-14 (`backup.dump_failed`, exit 3, `Error 2013: Lost connection to server during query when dumping table idempotency_keys at row:
43208`), and the `@live` check that the last good backup is younger than 26 hours went red, as it should. `idempotency_keys` had grown to
45,413 rows and 603.6 MB because nothing deleted an expired snapshot unless its own key came back.

- **`bakery:prune-idempotency`**, daily at 02:00 in the shop's time (before the backup of 02:30), `withoutOverlapping`. It deletes a
  snapshot 24 hours after its own `expires_at` (`bakery.idempotency.prune_after_hours`), so 48 hours after the write. An expired snapshot is
  never replayed, so no answer changes, and the day of margin keeps the expired answers for whoever looks into a retry the morning after.
  - It works in chunks of 500 ids read on the `expires_at` index, each deleted by primary key in one statement, and only while the run
    holds that key's idempotency lock, so a row a request holds right now stays.
  - It stops at the first chunk after 15 minutes and goes on the next night.
  - `PruneIdempotencyKeysTest` (module:shared) covers expired, fresh and in-flight rows, the chunks, the budget, the option checks and the
    schedule.
- **The clients lift the limit on their command line.** `mysqldump --max-statement-time=0`; `mysql --init-command=SET SESSION
  max_statement_time=0` for the drill. Checked against the MariaDB 10.3 to 10.11.19 clients:
  - mysqldump already sends `SET @@MAX_STATEMENT_TIME=0` by default. The flag keeps a host option file (`~/.my.cnf`) from putting a limit
    back.
  - mysqldump refuses `init-command` in its option file (exit 7), so that route would have broken every backup.
  - A dump stopped by the limit fails with 1969. The live 2013 is a dropped connection: the same line was reproduced with a reader that
    stalls past `net_write_timeout`, and a host watchdog would end the same way.
  - So the prune is what fixes the failed nights. ADR 0028 names what to read on the host (read only) and the tables that may need a
    different dump later.
  - `StatementLimitTest` (group ops, backup-drill job) runs the real clients on the CI MariaDB 10.11 under a 10 ms global limit set as root.
    A plain read of a 120 MB table stops with 1969, and `backup:run` dumps it to its last row. A host `~/.my.cnf` that stops a bare dump
    does not stop `backup:run`. A restore statement the limit stops is restored.
- The runbook (`backup-restore.md`) has a section on the 20-second limit and the new 02:00 job, and `server.md` lists the prune.

Claim restated at `19bf22c`; the tag stays on `2f6bbd9`.

**The outbox across tabs, and queued writes that keep their context (phase-6/outbox-integrity, ADR 0029; from the review of the app's
implicit state machines, 2026-11-20).**

- **Two tabs no longer erase each other's queue.** A tab writes only the records it changed (`apply`, never a clear) and folds in what the
  other tabs wrote (`mergeQueue`, after a "changed" message on a BroadcastChannel). One tab sends at a time, under a Web Lock. The tab
  that sent a write passes the answer to the tab whose screen waits for it.
- **A queued write keeps its station.** Its `X-Station-Id` is the one picked when it was queued, so a payment queued on the till and sent
  from the kitchen display stays on the till's shift. A write queued before this change goes with the station of the moment, as before.
- **One waiter's refusal stays with that waiter.**
  - An ended acting session on a queued write locks the pad only when it was the session of the waiter who has the pad now.
  - "Edit and resend" fills only that waiter's cart. Until then the panel says whose order waits (new keys `pad.restore_other`,
    `pad.restore_other_unnamed`).
- **A database upgrade by a newer tab no longer leaves writes unsaved.** The connection is opened again on the next use. If a write still
  fails, the shell says the waiting changes live in this page only (`outbox.not_durable`).
- **A send pass stops when its account signs out.**
- **Tests.**
  - `offline-tabs-logic.spec.ts` (no browser): the merge and diff rules over one shared store, the frozen station header, the pad lock
    rule and the cart owner.
  - `offline-tabs.spec.ts` (p5-offline, CI stack): two tabs of one tablet, offline, each send an order. Both are in IndexedDB, both
    survive a reload, and each reaches the API once. A write queued after another page upgraded the database is still stored.

Claim restated at `e563c06`; the tag stays on `2f6bbd9`.

**The sign-in's races (phase-6/session-races; the implicit-state review of 2026-11-20, items 8 and 25).** `lib/session.ts` applied every
GET /me answer whenever it arrived. A device that still held an old token checked it when a page opened. If the person signed in while
that check was slow, its late 401 forgot the new token and sent them back to the sign-in page, and a late 200 put the old person back.

- **Generations.** A sign-in, a sign-out and an expiry each start a new generation. A /me answer counts only while the generation it was
  asked in is still the current one. This also fixes a sign-out during the start-up check, which used to end "signed in" with no token.
- **No answer is asked again.** A start-up check, or the /me read after a sign-in, that gets no answer (network, 5xx) is asked again after
  5, 15, 30 and then every 60 seconds, and at once when the connection comes back. Before, the sign-in answer (no work stations, no
  device) stayed for the whole visit, so a chef could not open the kitchen display until a reload. A refusal of that read keeps the
  sign-in answer and does not ask again; the next refused call signs out, as every call does.
- **The start page offers Retry.** It said "Checking…" for ever when the check got no answer, because only the guarded pages had the
  network message and Retry. It now shows the same message and button (`SessionUnreachable`).
- **A deliberate sign-out comes back to the screen it left.** It went to `/login` without `next`. The sign-in page now returns there
  when the next person's role opens that screen (`useFinishSignIn` checks `canOpen`), so a shared till stays the till. Anyone else lands
  on their own screen. The start page and the sign-in page carry no `next`.
- **Not a defect: `expired` is reset.** A sign-in and a sign-out both clear it. The "Your sign-in has ended" line stays only on the
  sign-in page until someone signs in again, which is what it is for.
- **Tests:** `screens-session-logic.spec.ts` (p6-a11y) replaces fetch and releases each /me answer in the order the test chooses: a late
  401, a late 200, a sign-in slower than the old check, a sign-out and an expiry during the check, the retry after no answer, the retry
  dropped by a sign-out, the sign-in's own /me failing or refused, and the sign-out's target. Eight of its eleven cases fail on the code
  before this change. `screens-session.spec.ts` (p6-a11y) runs the first race in the browser: the old token's /me is held by a route
  while the E2E admin signs in through the form, then answered 401, and the admin stays on Today with the new token. It also checks the
  start page's Retry.

Claim restated at `a36da5e`; the tag stays on `2f6bbd9`.

**The short-code lockout counts honestly (phase-6/short-code-lockout; Ramin, 2026-11-20, item 7 of the implicit state machines review).**
Two faults in "5 attempts then 15-min lockout", no change to the API's answers or to the audit:

- **A lock that ran out did not give the tries back.** A named person's `short_code_attempts` stayed at 5 when `pin_locked_until`
  passed, so one wrong try after the 15 minutes made it 6 and locked them again. An expired lock now starts the count at 0, so the
  person has 5 tries again. A right code still resets both columns.
- **Parallel tries could check more than 5 codes.** Both counters read the count, checked the code, then wrote the count back, so a burst
  of tries all read the same number.
  - The named person's row is now locked (`FOR UPDATE`) while the code is checked and the count written.
  - The entry point's `AttemptCounter` takes an attempt before the code is checked, by an atomic cache increment (`reserve`). A try
    past the 5th of a window is refused with `identity.short_code.locked` without its code being checked.
  - A try refused only because the named person is locked gives its attempt back (`release`), so asking for a locked person still never
    locks the pad. The manager-PIN prompt (`Access::verifyPinFor`) uses the same counter, so it gets the same fix.
- **Tests.**
  - `ShortCodeVerifyTest`: the person's fresh 5 tries after the lock, the second lock, and the pad's fresh 5 tries. It also checks
    that asking for a locked person does not count against the pad.
  - `tests/Gate/ShortCodeLockoutRaceTest.php` (group concurrency): ten forked tries at once, against one named person and against one
    pad, on the database cache store as on the live host. In both, exactly five are checked (401) and five are refused as locked (423).

Claim restated at `43d6527`; the tag stays on `2f6bbd9`.

**A refusal is not replayed once its cause is fixed (phase-6/idempotency-keys; ADR 0030).** The API stores a refusal (4xx) for its
Idempotency-Key and replays it. Most of the web's forms kept the key until a success, so a second tap after the cause was fixed (a shift
started, stock bought) got the stored refusal again until the page was reloaded.

- **One rule, `outcomeUnknown`.** A key is kept only while the outcome is unknown: no answer, a 5xx, or the same key still running. Every
  form's key holder lets the key go on a definite answer, with `failed(error)` beside `done()`.
- **The production board's drops** keep one key per write and request across the retries of a move. Before, every write took a new key.
- **The void and refund dialogs** choose their key from their request without the PIN, as the API's fingerprint does. A changed request
  is now a new request instead of `422 key_reused`.
- **The shift bar's start key** is named by its station.
- **The transfer request sheet** keeps its client_uuid only across an unknown outcome. When the API answers with a first request the person
  has since changed, the sheet shows that transfer and says the change was not sent (en and am).
- **Tests.** `e2e/p6/screens-idempotency-logic.spec.ts` covers the rule. `e2e/p6/screens-idempotency.spec.ts` runs on the CI stack:
  - a confirm refused for want of stock goes through on the same tap once the store bought more;
  - a lost answer followed by an edited resend leaves one transfer, for the first quantity, and the sheet says so.

Claim restated at `06f9063`; the tag stays on `2f6bbd9`.

**Claims that outlive a lock: notification deliveries and in-flight idempotency keys (phase-6/delivery-and-key-locks, ADR 0031; items 13
and 14 of the review of the app's implicit state machines, 2026-11-20).**

- **A notification delivery is sent once, also when two copies of its job run.** `DeliverNotification` takes the delivery's own lock
  (`CLAIM_SECONDS`, 60 s, below the queue's `retry_after` of 90 s), reads the row again under it, and only then checks "pending" and sends.
  A copy that finds the lock taken does nothing; `failed()` respects the lock too. A worker that dies mid-send leaves a lock that has
  expired by the time the queue hands its job out again, so the delivery is retried or failed, never stranded.
- **A push send ends inside the claim.** The push library's auto-discovered HTTP client had no timeout; `PushDriver` now gives it 20 s
  (5 s to connect).
- **A slow write runs once under its Idempotency-Key.** The key's row is written "in flight" (no answer) before the handler runs. A request
  that finds it without an answer gets `409 idempotency.in_flight`, also after the 60 s lock has run out, until the row is older than
  `abandon_after_seconds` (300 s, `config/bakery.php`): then its request died and the key runs again. An answer that is not kept (5xx, a
  refused request with a secret) or a handler that throws removes the row, as before.
- **Tests.** `DeliveryClaimTest` (group concurrency): a second copy started while the first is sending sends nothing, a held claim stops
  `handle` and `failed()`, the claim's timings. `IdempotencyMiddlewareTest`: a duplicate after a slow first request's lock ran out gets 409
  and the write runs once; an in-flight row just before and after `abandon_after_seconds`; 422 in flight. The race cases fail on the code
  before this change.

Claim restated at `cf402a3`; the tag stays on `2f6bbd9`.

**Screens that stuck or said something untrue (phase-6/stuck-screens; the implicit-state review of 2026-11-20, items 16 to 23).** Web
only. Each was read in the code before it was changed; all eight were real.

- **16, Enrol this device.** With `renew` (a tablet enrolled in another branch) the old code gave the device a new id before the enrolment
  was sent, so a failed enrolment left the tablet with an id nobody had enrolled, and enrolled in neither branch. The new id is now made
  once, sent as the fingerprint and as `X-Device-Id` on every try (`RequestOptions.device`), and kept as the device's id only once the API
  has enrolled it (`newDeviceId`, `adoptDeviceId` in `lib/device.ts`).
- **17, the production board.** A start dropped while offline is queued, so the board kept the card in its new column until it read a newer
  version of it; when the outbox had that start refused later, the version never changed and the card stayed there until a reload. The
  card now remembers its queued write and goes back when the outbox holds it as a conflict (`refusedMoves`), and the board says so. Accept
  and start are two writes: when the accept went through and the start did not, the board said the card "could not be moved"; it now says
  it is accepted for the baker but not started. The card's button (`cardMove`) was a second copy of the drop rules; it is now the drop on
  the card's next column (`nextColumn`, `dropMove`), and a test checks it against the old rules for every person and state.
- **18, the pad's cart.** A send that could not be queued (nobody signed in under the pad) left the cart on "Sending" for ever; it now ends
  with a message. A second Clear while the first cancel waited queued a second cancel, which the API refused into the conflict tray; Clear
  now queues one cancel per order (`cancelWaits`).
- **19, the tray's look-up.** A send whose answer was lost counts as landed when the order shows a status only a sent order reaches. Paid
  and voided were missing, so a quick cash sale showed as a refused send. Cancelled still does not count (an open order is cancelled
  without being sent). `offline-logic.spec.ts` had pinned voided as not landed; it now follows the API's transitions.
- **20, the void dialog.** It sent every order that was not sent-to-served (or voided) to the refund, open and cancelled ones too, which
  the API refuses. `voidPath` follows the API: void (or a payment void) while sent and not paid, refund only once closed, and for an open,
  cancelled or paid-not-closed order a plain message.
- **21, the shift bar.** Every status but opening and open showed as "counting" and offered the count. Each status is now mapped: an ended
  or scheduled shift (pending approval, locked, cancelled, scheduled) holds no station, so the bar is idle and a shift may start; a status
  this build does not know shows no state and no action. The count panel's cash declaration set the write counter to 1 or 0, so the end of
  one save could say another was done; they are two flags now. The station a screen works at was cleared by the old screen's cleanup when
  a route change mounted the new screen first; each screen now holds a claim (`useActiveStation.claim`) and lets go of its own only.
- **22, the kitchen display.** A line showed "Sending…" for any queued write with its id, an order's cancel included (an order id can be
  a line id); only a line's own writes count now (`lineWaits`). After an accepted tap, Accept was free again until the display read the
  line's new status, and a second tap made a write the API refused into the tray. A tap now holds the line's buttons until the new status
  is read, a refusal lets go at once, and no hold lasts longer than 15 s (`tapHolds`).
- **23, the device hold.** The outbox kept two flags: `held` (what the tray and the sync chip say) and a module flag that stopped the
  timers, reset at every pass. They could disagree in both directions. `held` is now the only one: the timers stop while it is set, and any
  answer past the device check (an acceptance, a refusal of the write itself, or another tab's acceptance) clears it.
- **Tests.** `screens-stuck-logic.spec.ts` (p6-a11y) covers each item without a browser. `screens-stuck.spec.ts` (p6-a11y, CI stack)
  holds the kitchen display's reads after an Accept the API took, and checks that a second tap makes no second write and nothing lands
  in the tray. The cart and the production board's rollback are covered by the logic spec only.

Claim restated at `84aa4bc`; the tag stays on `2f6bbd9`.

**The pay sheet across a rotation, and the low items of the review (phase-6/pay-sheet-and-polish).** The rest of the web's implicit
state machines from the 2026-11-20 review:

- **Item 4, the pay sheet.** Turning the till across 1024 px mounted the sheet again in another place. A payment on its way lost its
  "Taking payment…", Complete became pressable again, and the answer's change to give was gone. Only the batch's key stood between that
  and a second charge. Now `Modal` takes `inline` and keeps one element tree for both looks, and the till gives the sheet one place at
  every width. A rotation only changes classes.
- **Item 29, two photo picks.** The slower of two picks of one row could overwrite the newer. The latest pick wins, and an older one's
  photo is let go of. Removing the row lets go of a pick still on its way.
- **Item 24, the sync chip.**
  - **Before the queue is loaded,** it says "Checking…" instead of "all sent".
  - **Other accounts' writes.** It counts the signed-in person's own writes. Another account's writes wait until that account signs in,
    and the band under the bar says so apart.
  - **Conflicts.** The count is the tray's entries, so a write held back by another refused one is no longer counted twice
    (`lib/syncState.ts`).
- **Item 27, a feed's answer older than the screen's own change.** The bell's unread count came back for a moment after "Mark all as
  read". `LiveFeed.amend` now drops the answer of a look asked before the change and looks once more. That look starts from where the
  dropped one asked: its ETag and cursor are not kept.
- **Item 28, the transfer sheet.** "Enter a quantity" no longer shows beside an earlier refusal. Editing the quantity clears both, and a
  quantity refused on the tablet clears the server's old message.
- **Item 30, a new version.**
  - **The new worker waits.** The shell cache no longer takes over open tabs (`skipWaiting` off), so the old worker keeps serving the
    files a tab started with.
  - **Reload.** The tab says "A new version of the app is ready" and offers Reload once nothing waits on the tablet. Reload posts
    `SKIP_WAITING`.
  - **A part that cannot load** (a file a deploy removed) reloads the page once, if nothing waits and the connection is up. Otherwise
    the tab asks for a reload, which is offered while what waits is saved on the tablet.
  - **New versions** are looked for every 30 minutes (`lib/swUpdate.ts`).
- **Item 31, printing without print.view.** Without `GET /print-jobs` the screen only had the job's first answer, so it said "Waiting for
  the printer" for ever and Print stayed disabled. It now says the receipt was sent, asks the cashier to check it came out, and keeps
  Print. No server permission changed, and no role holds print.create without print.view today.
- **Tests.**
  - `e2e/p6/screens-polish-logic.spec.ts` covers the chip's counts, the dropped feed answer and the update rules.
  - `e2e/p6/screens-pay-rotate.spec.ts` runs on the CI stack. It holds a payment's answer while the window turns from 1280 x 800 to
    800 x 1280 and back. The sheet keeps "Taking payment…" with Complete gone, the batch is sent once, and the change stays after the
    answer.

Claim restated at `1afab70` (rebased onto main bff879f, after the stuck-screens and claims-that-outlive-a-lock paragraphs); the tag stays
on `2f6bbd9`.

**Records say what may happen next (phase-6/allowed-actions, ADR 0032; the implicit-state review of 2026-11-20, item 33), the API half.**
The web copied about a dozen of the API's rules (who may approve a count, which card a baker may drag, whether an order may still be
voided), three of them already wrong. Every record with a status machine now carries `actions`: the moves the person looking may make
now, one name per write endpoint.

- **The records and their names:**
  - order: `edit`, `send`, `cancel`, `void`, `refund`
  - order line: `accept`, `ready`, `reject`, `serve`; the station tickets carry the station's three only
  - payment: `verify`, `dispute`, `void`
  - production request: `assign`, `accept`, `start`, `finish`, `confirm`, `send_back`, `cancel`
  - transfer: `confirm`, `reject`
  - purchase: `edit`, `confirm`, `cancel`
  - shift: `join`, `leave`, `close`, `cancel`
  - count: `approve`, `cosign`, `reject`, `unlock`
- **The list and the action read one method.** Each action's rule is now a static `verdict()` method (`App\Shared\StateMachine\Verdict`:
  allowed, repeat, or refused with the refusal the action throws). The action reads it before it writes, and again under its lock. The
  record's `*Actions` class reads the same method, for the person who acts, with the route's and the action's permissions, asked once per
  answer.
- **One copy disagreed with the API.** The count screens said the person who counted never rejects their own count; the API lets a holder
  of `shifts.approve` send their own count back, as a recount. The list follows the API.
- **A matrix per record proves the list.** `Tests\Support\ActionsMatrix` builds the record in every state it can be in. For every role of
  the bakery it reads the list through the API and calls every endpoint in a rolled-back savepoint. It fails on any move the list offers
  and the API refuses, or the other way round. The only exception is a refusal for the person's situation (`payments.shift.required`,
  `inventory.shift.required`): it means "start a shift first", not "never".
  - The tests: `RequestActionsTest`, `CountActionsTest`, `ShiftActionsTest`, `OrderActionsTest` (orders and lines), `PaymentActionsTest`,
    `InventoryActionsTest`.
  - They were checked against a wrong list: a cancel offered to everyone failed in every state where the API answered 403.
- **A mirror for screens without a record.** `php artisan bakery:state-machines` writes `apps/web/src/lib/api/stateMachines.ts` from the
  status enums: their values, transitions, the statuses reachable from each, the terminal ones, and their yes/no questions (`isRunning`,
  `isSubmitted`, ...). `tests/Unit/StateMachinesMirrorTest.php` fails when the committed file is not the command's output, or misses an
  enum.
- **Still to come.** The web reads the lists and the mirror in the second half of this item, a pull request of its own.

Claim restated at `9e8e8d9` (the reads that compare a whole record now leave its reader-dependent `actions` out); the tag stays on `2f6bbd9`.

**Two live flakes after the review's fixes (phase-6/live-flakes).** Both passed on their retry; one was the app, one the test.

- **A write while a screen's first load is out (app).** `p2 purchase-admin` (deploy 44787036661) saved a reorder rule and waited 15 s
  for its item on the reorder list. The trace shows the screen's first `GET /reorder-list` sent at 41.454 s and still out when the
  rule's POST answered at 41.940 s. The write's `invalidateQueries` refetched the rules table but not the list. TanStack Query (5.104.4,
  `Query.fetch`) hands an invalidation the in-flight load's promise when the query has no data yet (`cancelRefetch` only acts once it
  has data), and that load had been sent before the write. Any screen could show a list from before a write made in its first
  moments, until something else refreshed it. It was not the live feed change of #162: the reorder list is a plain query.
  - **Fix.** `lib/api/queryClient.ts`: the app's `AppQueryClient` (used by `components/Providers.tsx`) first cancels, silently, the
    in-flight first load of every shown query an invalidation matches, so the refetch it starts is sent after the write. Queries with
    data, queries nobody shows, and an invalidation that does not refetch shown queries (`refetchType` "none" or "inactive", where a
    cancelled load would never be replaced) are left as before. One place, so the 58 invalidations need no change.
  - **Test.** `e2e/p6/screens-query-refresh-logic.spec.ts` releases the server's answers in order: the stock QueryClient keeps the
    pre-write list (the bug), the app's client refetches and shows the write.
- **"My figures" read while Today was loading (test).** `p4 dashboards-live` (deploy 44778440203) clicked Today and read the "My work"
  row headers once. The visibility check had matched the 30 days' table, and the read came while Today's `GET /analytics/staff` was still
  out (the trace shows it unanswered), so it got no row headers. The test now waits for Today's answer and polls the row headers.
- **Seen on this branch's CI, not caused by it.** `p6 screens-board-drag` (the overseer's keyboard move to Done today) failed both tries
  in run 44794910167: the card was lifted, Done today said "Drop here", and ArrowRight left it over Pending confirmation. The overseer's
  page made no invalidation (the trace has only its first loads and the feed's 304s), and a re-run of the same commit passed. It is a
  flake of the keyboard move itself, left for its own look.

Claim restated at `2cdd142`; the tag stays on `2f6bbd9`.

**Records say what may happen next, the web half (phase-6/allowed-actions-web, ADR 0032; the implicit-state review, item 33).** The screens
now offer exactly the moves a record's `actions` list, and copy none of the API's rules. `lib/api/actions.ts` reads the lists (`may`).
Where a screen has no record, it reads the generated mirror instead (`onlyThrough`, `statusesWhere`). A record read before the API listed
its actions offers nothing until it is read again.

- **What switched:**
  - The outbox's sent statuses are the generated order machine's: the statuses only `sent` leads to.
  - The void dialog and the order record: the order's `void` and `refund`, and each payment's `void`.
  - The shift bar: the shift's `join`, `leave`, `close` and `cancel`. A running shift is named by the generated `isRunning`. Starting a
    shift stays the person's `shifts.count`, since no shift exists yet.
  - The shifts overview: an opening shift's `cancel`.
  - The production board: its drops, the card's button and the request card's buttons are the request's actions. The person and the
    batch only choose the words of a refused drop.
  - The count review: the count's actions.
  - The kitchen and bar displays: the line's `accept`, `ready` and `reject`.
  - The pad: the line's `serve` and the order's `cancel`.
  - The transfers screen and the purchases screen: their records' actions.
  - The payment's `verify` and `dispute`.
- **Two copies disagreed with the API, and now follow it:**
  - A manager or admin who counted a count is offered Reject (a recount), which the API allows.
  - A transfer's Confirm and Reject show only for someone who works at the source's station, not for every holder of
    `transfers.confirm`.
- **Unchanged words and layout.** The only change is buttons that appear or disappear because the API says so. A queued kitchen line
  keeps Accept and Reject; Ready stays the step after Accept, although the API also allows it straight away.
- **Not switched, by design (ADR 0032):** paying (`isPayable`, the till's own rule, decided by Payments) and the receipt's availability.
  Neither is a move on the record.
- **The keyboard flake above, found.** dnd-kit's `KeyboardSensor` lifts the card at once, but adds its keydown listener only from a
  `setTimeout` it sets at pickup. Chrome runs input before timers, so the test's ArrowRight, sent the moment the grip read pressed, could
  reach the page first and be dropped. It is test timing: no person types inside one timer tick. `screens-board-drag` now waits for one
  timer of the page's own, set after the sensor's, before the arrow. No sleep, no retry.
- **Tests:** the logic specs read `actions`.
  - `screens-stuck-logic` proves the card's button is the listed move for every person and state, and that nothing is offered with
    nothing listed.
  - `screens-production-logic`, `handover-count-logic`, `handover-shift-bar-logic`, `pay-admin-logic` and `pay-timeline-logic` pin down
    the rest.
  - The CI stack's browser specs drive the switched screens against the API's real lists.

Claim restated at `96bc39f` (the void dialog reads the payments' own actions before it says nothing can be voided: a settled order lists no void of its own, its payments do); the tag stays on `2f6bbd9`.

**Phones and tablets, the foundations (phase-6/responsive-foundations, ADR 0033; Ramin, 2026-12-04).** Ramin found most screens not
mobile friendly, even on a large phone, and asked for every page to work on small phones and to be made for tablets, which most staff
will use. The survey found one layout switch at 1024 px, so a tablet held upright got the phone layout and a tablet on its side lost
264 px to the sidebar. This PR lays the ground the screens move onto, one PR each after it:

- **Device tiers (ADR 0033):** phone under 600 px, `tab:` from 600, `lg:` from 1024, `desk:` from 1366. `lib/useLayout.ts` answers the
  same tiers in JS, for behaviour only.
- **The page:**
  - `viewport` (device width, `viewport-fit=cover`, the keyboard resizes the layout) and `min-h-dvh`.
  - The safe-area utilities and touch defaults: no double-tap delay, no tap flash, fields at least 16 px on touch.
  - `public/manifest.webmanifest` with the app's icons, so a tablet or a phone installs it and opens it standalone.
  - "Full screen" in the person's menu on a touch screen that can do it.
- **Dialogs and drawers:** a dialog is a bottom sheet on a phone and a card from 600 px. While one is open, the page behind does not
  scroll, Tab stays inside it, and a focused field is scrolled above the keyboard (`lib/layers.ts`).
- **Touch sizes:** section tabs, segments, the search's clear button and the roster's week buttons are 40 px, 44 px on touch. The
  pad's stepper is 44 px. Every section's tab bar (inventory, payments, shifts, analytics) is one row that scrolls sideways, with the
  current tab in view, instead of wrapping into rows.
- **Wall screens stay on:** the kitchen and bar displays and the production board hold a screen wake lock (`lib/useWakeLock.ts`).
- **Proof:** `screens-responsive` (p6-a11y) opens every page of the access table as the demo admin:
  - **Widths:** 360 and 390 (en and am, mobile with touch), 768, 820, 1024, 1180 and 1366 (touch), and 1440.
  - **Fails:** when a page scrolls sideways, naming what sticks out.
  - **Records:** touch targets under 44 px, and saves every page at 390 and 820 in the artifact "screens".
- **First run of the sweep:** the catalog and the shift history scrolled sideways on phones. A table's reader-only label (its
  "Review" column's name) is placed absolutely, and a scroll box that is not `relative` let it out to the page's edge. Every sideways
  scroll box is now `relative`, and the sweep names such an escaped element.

Claim restated at `ebd42e0`; the tag stays on `2f6bbd9`.

**Phones and tablets, the frames (phase-6/responsive-frames, ADR 0033).** The second part of the series: the two frames every screen
sits in.
- **Station bar** (`AppShell` StationBar, the pad, till, kitchen and bar displays, production board and count):
  - **Sticky and one row from 600 px:** the bar sizes itself from its own width (a container), not the window's.
  - **Phone:** two short rows.
  - **Narrower bars:** the title shortens, and the screen's buttons drop their words for their icons, which readers still hear
    (`lib/topBar.ts` BAR_LABEL). The pad's "My orders" keeps its count beside the icon.
  - **On a phone,** the language button moves into the person's menu. Signed out, there is no menu, so it stays in the bar.
- **Admin console** (`AdminFrame`):
  - **Phone:** a sticky top bar with the menu drawer.
  - **Tablet portrait (600 to 1023 px):** a rail of icons with short names, the bell and the person's button. The full menu is one tap
    away in the drawer.
  - **From 1024 px:** the sidebar, narrower (240 px) up to 1366 px.
- **The drawer and the bell:** the drawer locks the page behind it and keeps the keyboard inside it. On a phone the bell's panel spans
  the screen's width.

Claim restated at `ef4ea85`; the tag stays on `2f6bbd9`.

**Phones and tablets, the tables (phase-6/responsive-tables, ADR 0033).** The third part: the admin console's tables, filters and charts.
- **Every kit table takes one of two shapes from its own box** (`lib/responsiveTable.ts`, `components/admin/kit.tsx` TableCard,
  InnerTable and the new ResponsiveTableBox):
  - **Cards:** when the box is under 560 px, or under 80 % of the table's minimum width. Each row is a card: its first cell the title,
    every other cell a line named by its column (read from the table's own header), its buttons the last line. Readers still hear a
    table: the parts get their roles explicitly.
  - **Table:** otherwise. It scrolls sideways with its first column held in place.
  - **What that gives:** a phone gets cards; a tablet held upright gets cards for the wide tables of figures and the table for the
    narrow ones.
- **Hand-made tables join the kit:** the catalog's two lists, a payment method's removed history and a shift's two cash tables.
- **Filters on a phone:** the audit log's, payments' and reconciliation's filters fold behind one "Show filters" button.
- **Charts:** narrow bar charts and Today's hourly chart name fewer hours, so the labels never collide.

Claim restated at `09b022d`; the tag stays on `2f6bbd9`.

**Phones and tablets, the stations (phase-6/tablet-stations, ADR 0033).** The fourth part: the screens staff work at all day, shaped for
a tablet first.
- **Pad and till order view** (`pad/OrderingSurface.tsx`, `MenuPanel.tsx`):
  - **Under 1024 px:** the order is a dock at the screen's foot ("N items · total", "View order"). It opens a sheet with the lines and
    their steppers over the menu, closed by "Hide order", Escape or a tap on the scrim.
  - **From 1024 px:** a side panel, 300 to 380 px wide.
  - **The menu:** fills its own width with cards about 156 px wide, so an upright tablet shows four columns.
- **Till:** in a dialog (a phone, an upright tablet), "Complete payment" stays at the sheet's foot while the rows above scroll. The
  waiting list is 280 to 360 px wide from 1024 px, which leaves room for the sheet on a 1024 tablet.
- **Kitchen and bar displays, production board:** on a tablet held upright and on a phone, one lane at a time behind a switcher
  (New · Cooking · Ready with live counts, a dot on a new ticket), its cards two abreast from 600 px. From 1024 px, all lanes side by
  side as before.
- **Shift count:** the count's lines become cards where the table does not fit (the tables kit).
- **Start page:** larger cards on tablets, with a pressed state for touch.
- **Touch targets:** 44 px where the sweep found them short: the catalog's row links, the people's on-call boxes, switches on a touch
  screen, Today's card links. The sweep now counts a field's frame and a card's stretched tap area as what a finger presses.
- **Table cards:** a column of buttons under a named column (the roster's days) keeps its label. Only an unnamed column is a row's
  actions.
- **Station bar after the captures** (they showed the kitchen display's and the production board's names squeezed to a letter at 820 px,
  and the till's bar four rows tall on a phone):
  - **Under 56 rem of bar:** the language button moves into the person's menu, the sync chip keeps only its dot, and the screen's Amharic
    name beside the English one is left out (the Amharic page names the screen in Amharic).
  - **The till's cash chip:** shows only its figure on a shorter bar; its words are still read.
- **After each deploy:** a new `@live` smoke (`screens-responsive-live.spec.ts`) opens the start page and Today as the E2E branch's
  admin at 390 px and 820 px, and fails if either scrolls sideways.

Claim restated at `f8bccba`; the tag stays on `2f6bbd9`.

**A screen that fails says what failed (phase-6/error-screen; Ramin, 2026-12-04).** Ramin's phone showed only the framework's line
"Application error: a client-side exception has occurred", and a phone has no console to read. The app had no error boundary.
- **Inside the shell** (`app/[locale]/error.tsx`): the failed screen is replaced under the bar by "Something went wrong on this
  screen" with Reload and Back to start, in the page's language.
- **When the shell itself fails** (`app/global-error.tsx`): the same page takes the whole document, its language read from the address.
- **What failed** (`components/CrashReport.tsx`): one block a photo can carry, holding the error's name and message, the page, and the
  first lines of where it was thrown. Reload first lets a waiting newer version of the app take over (the service worker's
  SKIP_WAITING), so a device holding an old copy loads the current one.

Claim restated at `442882b`; the tag stays on `2f6bbd9`.

**The first-time setup from the screens (phase-6/setup-screens; Ramin, 2026-12-09, ADR 0034).** Ramin asked for an in-app guide for
every role and, most of all, for the admin's first setup. A survey found that a new branch could not be set up from the screens: the API
had the endpoints, the web had no page for them. This PR adds those pages, so the guide only describes screens that exist.
- **Admin > People:**
  - **New station:** offers only the kinds the branch lacks, with names in both languages filled in from the API's defaults.
  - **Manage**, on each person: their work stations (counts here, oversees batches here) and a new 4-digit pad code, shown once.
  - **The people table:** shows each person's work stations and whether they have a pad code.
- **Admin > Inventory:**
  - **New stock place:** proposes the first kind the branch lacks, with its usual names and station.
  - **Opening stock (new page, admin only):** the admin types what is on the shelf now. The page writes the difference from what the
    ledger holds as one `count_adjustment`, and a bought item's opening cost, so saving the same count twice writes nothing. When the
    chosen place belongs to a station that runs shifts, the page explains the shift rule: start that shift, or count in the store and
    transfer.
- **Proof:**
  - `screens-setup-logic.spec.ts` checks the default names, which items are listed and costed, the base unit, the difference and who may
    open the page.
  - `screens-setup.spec.ts` does it all through the pages on the CI stack: a station, a person's work stations and pad code, a place, and
    an opening count and cost read back from the ledger, then the same count again writes nothing. It also checks the page at 390 px.

Claim restated at `fd72b6d`; the tag stays on `2f6bbd9`.

**The setup checklist, the in-app Help and the setup's last gaps (phase-6/setup-checklist, phase-6/help-center, phase-6/setup-gaps;
Ramin, 2026-12-09, ADR 0034).** These continue the first-time setup above.
- **"Set up your bakery":**
  - The admin's Today shows the setup as 13 steps, in the order they depend on each other.
  - Each step ticks itself from the branch's own data and links to its page.
  - The card can be folded and goes away when every step is done.
  - Admin > System always lists the same steps.
  - A source that cannot be read leaves its step unknown, and an unknown step alone never keeps the card on screen.
- **Help, at `/help`:**
  - It opens for everyone, signed in or not, in both languages.
  - The Help home has a search over the guides.
  - The guide page has its contents, numbered steps, Tip and Careful boxes, zoomable pictures and an "Open this page" link.
  - The first guide is "How the bakery system works". Its "Who does what" table is checked against the API's permission matrix.
  - Help is linked from the account menus, the admin sidebar, the start page and the sign-in page.
  - The role guides and the setup guide, with their screenshots, follow in their own PRs.
- **The gaps the setup guide would otherwise have had to skip:**
  - **Where a product is made:** "Made at" for a product made to order, so its lines reach the kitchen or bar screen. "Baked at" for one
    made in batches, so the planner and New batch can ask for it. Both are on the new item page and on the product's page, and the
    products step waits for both.
  - **A person after adding them:** their name, role, language, whether they can sign in, and a new password, from Manage. The admin's
    own role and status stay out of reach there.
  - **A station after adding it:** its names and its shifts switch, from Edit in the stations table.
- **Proof:**
  - `screens-setup-logic.spec.ts` checks the checklist's rules and which station writes a save sends.
  - `screens-help-logic.spec.ts` checks that every guide word exists in both languages with no English left in the Amharic, every page
    and link exists, and "Who does what" matches the matrix.
  - `screens-setup.spec.ts` does the details, the password, the station edit and the checklist through the pages.
  - `new-item-recipe.spec.ts` creates a product made at a station and reads its station back.
- **Left open:** the API does not yet refuse an admin who demotes or switches off themselves (or the last admin) through
  `PATCH /users/{id}`. The screen keeps it out of reach; a server rule is a follow-up.

Claim restated at `30cefd7`; the tag stays on `2f6bbd9`.

The first-time setup guide, linked from the checklist (ADR 0034):

- **The guide:** `help/setup` takes a new bakery from an empty branch to open in 14 sections, in the order the data depends on:
  - before you start, the first sign-in, the name, logo and clock, stations, stock places;
  - the menu (categories, ingredients, products, where each is made, the recipe and the price), suppliers, opening stock;
  - payment methods and the receipt, tables, people (their work stations and pad codes), tablets;
  - the counting rules, shift times, the roster, low-stock alerts, and a practice round before the first day.
- **True to the screens:** every button and field the guide names is read from the app's own messages, in both languages. What the
  ledger refuses is said as it is: a station that runs shifts takes stock only while its shift is open, so the opening count goes into the
  store, and each station asks the store for its share once its first shift is open.
- **From the checklist:** each step of "Set up your bakery" links to its step of the guide, and the card to the whole guide;
  `screens-help-logic.spec.ts` checks that every such link lands on a step the guide has.
- **The specs that make a product in batches** through the form (the refund settings, the admin smoke) now choose its Baked at station,
  as the page asks since the gaps above.
- **Pictures:** the guide reads without them for now; they come from a capture spec run on a fresh branch on CI, in their own PR.

Claim restated at `e6270ff`; the tag stays on `2f6bbd9`.

screens-setup read a person's language back through `GET /users/{id}`, which the API does not have (405); it reads the people list.

Claim restated at `45503a6`; the tag stays on `2f6bbd9`.

The setup guide's pictures, made on CI (ADR 0034, decision 4):

- **`screens-guide-setup.spec.ts`** sets up a brand-new "Guide Bakery" branch (its admin made by `e2e.yml`, CI-only credentials like the
  E2E admin) in the guide's order, and photographs each of its 28 steps in English and Amharic at 1180 x 820, with numbered markers over
  the controls the text names. It ends on the setup checklist reading 13 of 13: the proof that a new bakery can be set up from the screens.
- **The pictures** go up in the `screens` artifact; `scripts/guide_shots.py` turns them into WebP under `public/help/`, which the owner
  reviews and commits (the pipeline never commits).
- **Offline:** the service worker leaves `out/help/` out of the precache and keeps a picture once a page has shown it (`help-images`,
  StaleWhileRevalidate); `web-build` checks both, and that the help pages are in the export.

Claim restated at `981effe`; the tag stays on `2f6bbd9`.

The setup guide's pictures, committed:

- **56 WebP pictures** (28 steps in English and Amharic, 2.8 MB, none over 250 KB) under `public/help/<locale>/setup/`, each reviewed
  by eye. The capture spec was corrected until every marked control is in its picture: the first control's label kept clear of the top,
  every number drawn above every ring, the clock waiting for the health panel, and the receipt and the transfer dialog photographed in
  taller windows so their last buttons stay in view.
- **`guides.ts`** marks those 28 steps `shot: true`, so the guide pages show them; `screens-help-logic.spec.ts` checks each has its
  file in both languages and stays small.
- **The @live job** may take 45 minutes: its runs take 23 to 29, and a single retry cancelled it at 30.

Claim restated at `e940d05`; the tag stays on `2f6bbd9`.

A branch always keeps an active admin (found while writing the admin's guide):

- **`PATCH /users/{id}`** refuses an admin taking away their own admin role or switching off their own account (409
  `identity.user.self_lockout`; another admin may do it), and refuses demoting or switching off the branch's last active admin, whoever
  asks, a manager given `people.manage` as an override included (409 `identity.user.last_admin`). Admins who are switched off, and those
  of other branches, do not count. The check runs inside the audited write with the branch's admins locked, so two admins demoting each
  other at once cannot both pass. The person drawer already disabled these controls on one's own row and shows the API's message for
  the rest; the API now holds the rule.
- **Switching a person off or giving them a new password ends their sessions:** their bearer tokens are deleted, so a tablet signed in
  as them gets a 401 and goes back to the sign-in page (before, a switched-off person's tablet stayed signed in and every call was
  refused with a 403, and an old password's sessions went on). Someone changing their own password keeps the session they changed it in.
- Messages in English and Amharic; three feature tests in `UsersEndpointsTest`.
- The `@live` admin smoke narrows the catalog to its own run with the search box before looking up a row: the live catalog holds
  thousands of items left by earlier runs, and the unfiltered lookups timed out. The setup screens spec, which gives the shared waiter a
  new password through the person drawer, now drops the sessions the test run keeps for them (in the worker and in the run's token
  file), since that password ends them.

Claim restated at `d9453fd`; the tag stays on `2f6bbd9`.

A wrong pad code locks only that waiter (Ramin, 2026-12-10: "the lock is per waiter and not every waiter; a manager clears the tablet
lock; manager closes shifts too"), ADR 0035:

- **The pad asks who you are, then your code.** `POST /short-code/verify` with `user_id` counts a wrong code against that person only
  (`short_code_attempts`, `pin_locked_until`); the tablet's own count is neither checked nor raised, so after five wrong codes that waiter
  waits 15 minutes while the others keep unlocking the same pad. A code sent without a name (an older client) still locks the tablet.
- **`GET /short-code/people`** lists the branch's people holding a code, by name, each with the seconds their lock still runs; the names
  step shows a lock on a locked person's button.
- **A manager clears a lock:** `POST /short-code/clear-lock` with `{ user_id?, pin }` and an Idempotency-Key. The PIN must hold the new
  `pad.clear_lock` (manager and admin, granted by a migration since a deploy runs no seeder), checked with `Access::verifyPinFor`, which
  locks the prompt after wrong PINs as for voids and refunds. It lifts the person's lock and this tablet's own, in one audit row that
  names the pad account as actor and the manager as acting user. The lock screen shows how many minutes are left and "A manager can clear
  it". Pest in `PadLockClearTest`; the `@live` pad flow locks one waiter, unlocks the pad as another person, refuses a waiter's PIN and
  clears the lock with the manager's.
- **Managers close shifts:** already so (they count at every station through `stations.all`, and `CloseShiftTest` covers a manager
  closing any station's shift); the action's description now says so instead of naming `shifts.manage`, which is the admin's.

Claim restated at `586c928`; the tag stays on `2f6bbd9`.

A guide for every role (Ramin, 2026-12-09: step by step, with pictures, for every role), ADR 0034:

- **Seven guides** under Help, in English and Amharic: Admin (daily), Manager, Cashier, Waiter, Kitchen and bar, Bakers, and Common
  problems (40 problems, each with what to do). Each says what the role can open, the start of the shift, the main jobs step by step,
  the end of the shift and what to do when something goes wrong; the text names each control as the screen shows it.
- **"Guide for this page"** beside the title of each admin page opens the part of a guide that explains it (`lib/help/pageGuides.ts`;
  `screens-help-logic.spec.ts` checks every route and anchor).
- **Pictures:** `e2e/p6/screens-guide-roles.spec.ts` takes them on CI as each demo role, on Addis time; `shoot()` now refuses a
  picture whose marked control is cut off or under a sticky bar, naming the marker.
- **Found while writing them, fixed:** the kitchen and bar rail showed an order the waiter had not sent; the audit log kept two filter
  forms after Apply; the notifications for a count and the chain check now open their pages; the planner's notice and the System page's
  intro were corrected; the stock strip shows three whole rows (a third row was cut in half); a control's name in a guide wraps on a
  phone; Start on the production board no longer said to check the ingredients.
- **The pictures are in:** 73 steps of the six role guides carry one in each language, and the setup guide's were retaken (the English
  one of the bakery's name is kept). Each number sits by its own control, and a page is scrolled no further than its marked controls
  need. Known and small: some pictures cut an unmarked card at the bottom edge, and a few are taller than a tablet's screen.
- **Found in the pictures, fixed:** Today's "Sales by hour" cut the words morning and afternoon to "m…" and "aft…".

Claim restated at `5cd4453`; the tag stays on `2f6bbd9`.

Amharic units and cash refunds in plain words (Ramin agreed, 2026-12-10):

- **Units:** Amharic screens, notifications and the pad's shortfall message say ፍሬ, ቁራጭ and ትሪ where they showed the codes pcs, slice
  and tray (`lib/useUnitText.ts`, `Shared/I18n/UnitText.php`). Grams, millilitres and the rest keep their symbols, English keeps its
  codes, and nothing stored changed.
- **Cash refunds:** the till's cash widget, the cash declaration and the cash summary say how much was given back in cash refunds when
  there were any, so the expected cash can be added up by hand. No figure changed.
- **The guides' pictures were retaken** with both changes, and each number now sits on the edge of its own control, also inside another
  marked area (the English one of the bakery's name is kept). The picture script frames a page again when something above loads late.
- **Open with Ramin:** a native speaker's read-through of the Amharic guides and of the new refund wording.

Claim restated at `PENDING`; the tag stays on `2f6bbd9`.

## What stays open after the claim

- [ ] Ramin: the open questions marked as his call (Q1 code-only sign-in, Q2 a refunds list, Q3 the branch name and switcher, Q4 that the
      photos' licences meet the plan's rule), when convenient. The tests do not check Q4's point, and the photos ship in this public
      repository, so read it before calling that part settled.
- [ ] Ramin: review the restyled screens on the live URL (Q18).
- [ ] Ramin: turn the one-click demo sign-in off (Admin > System > Demo sign-in buttons, as the demo bakery's admin) before the bakery
      uses the site, then remove the feature (ADR 0025, "Removal").
- [ ] Ramin: replace the demo photos with the shop's own through the product page's Replace, the weakest matches first (papaya juice, bottled water, Ethiopian coffee, bread roll, mulmul).
- [ ] Phase 5's open items, unchanged (`phase-5-report.md`).
