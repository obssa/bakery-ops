# ADR 0034: In-app help and the setup checklist

- Status: **accepted** (phase-6/setup-screens, 2026-12-09; built in the steps listed under Consequences)
- Date: 2026-12-09
- Phase: 6

## Context

On 2026-12-09 Ramin asked for three things:
- a step-by-step guide for every role, with screenshots, reachable from inside the system;
- an overview of how the system works for all roles;
- most important, how the admin sets the system up the very first time.

He chose a Help section inside the app, not the shared document, and, beside the written setup guide, a live checklist for the admin.

A survey of the web app (main `81d62ae`) found:
- **No help pages exist.** The only explanations are the `?` tips and the "How shifts work" card.
- **A new branch could not be set up from the screens alone.** The API had these endpoints since Phases 0 to 2, but no screen called them:
  - creating a station (`POST /stations`)
  - creating a stock place (`POST /locations`)
  - a person's work stations (`PUT /users/{id}/stations`)
  - a person's pad code (`POST /users/{id}/short-code/reset`)
  - the stock and cost a bakery already holds on its first day (`POST /stock/movements`, `POST /inventory/costs/{item}/opening`)
- **New branches start nearly empty.** A new branch gets only the payment channels and the variance reasons by itself (`BranchCreated`).

## Decision

1. **The setup screens come first.** A guide may only describe screens that exist.
   - **Admin > People:**
     - a New station form, for the kinds the branch lacks, named in both languages from the API's defaults (`lib/setupDefaults.ts`)
     - a Manage drawer for each person: their work stations (counts here, oversees batches here), and a new pad code that is shown once
   - **Admin > Inventory:**
     - "New stock place" on the Stock page
     - a new Opening stock page (`/admin/inventory/opening`, `inventory.adjust`, the admin)
2. **Opening stock is a count, not a delivery.**
   - **What is written:** the admin types what is on the shelf now, in the item's base unit. The page writes the difference from what the ledger holds as one `count_adjustment` (rule 1: the ledger stays the only way stock changes), with a `client_uuid`.
   - **Saving twice is safe:** the same count saved again writes nothing.
   - **Costs:** a bought item's cost goes through the existing opening-cost endpoint. That endpoint accepts it once, and its 409 `inventory.cost.exists` is shown as "already costed".
   - **The shift rule** (ADR 0013, on live): stock at a place whose station runs shifts changes only while a shift is open there, and the page says so. The guide's way is the store first, since it runs no shifts; each station then asks the store for its share by a transfer once its first shift is open (a transfer confirmed into a closed station is refused, `inventory.shift.required`).
3. **Help lives in the app** (later steps):
   - **Where:** `/app/{en,am}/help/…`, one fixed page per guide, because static export allows no dynamic segment beyond the locale.
   - **Who can open it:** anyone, without signing in, since the screenshots show only demo data.
   - **Languages:** the text is in the message files, so the bilingual checks cover it.
   - **Links:** from the account menu, the admin sidebar, the start page, the login page and each main page's header.
4. **Screenshots are made by CI and committed by the owner.**
   - A Playwright spec signs in as each demo role and captures each step, with numbered markers over the controls the text names.
   - The first-time setup is captured on a fresh branch, by doing the whole setup through the pages, so the guide is also a test that a new bakery can be set up.
   - The pipeline never commits (ADR 0006). The owner pulls the images from the run's artifact, reviews them and commits them as webp.
   - The service worker does not precache them, so a tablet's install stays small. A page read once is kept for offline use by a runtime cache (`help-images`, StaleWhileRevalidate, since a picture taken again keeps its URL).
   - `scripts/guide_shots.py` turns a run's `screens` artifact into `apps/web/public/help/<locale>/<guide>/<id>.webp`.
5. **The setup checklist reads live data** (later step).
   - Each step on the admin's Today page is done when the data exists, for example a station that serves orders, or every waiter holding a pad code.
   - Nothing new is stored, and there is no flag to forget: a branch that is set up shows no checklist.

## Consequences

- **The steps, one PR each:**
  1. the setup screens (this ADR's first PR)
  2. the checklist
  3. the Help center and its links
  4. the screenshot pipeline
  5. then the guides: how it works and the first-time setup first, then the floor roles, then the bakers, the manager and the admin's day
- **Each guide's screenshots are refreshed** by re-running the capture and committing the new images. A check fails when a guide names a screenshot that is missing in either language.
- **The People table gains two columns** (work stations, pad code) and a Manage button. On narrow screens it stacks as every table does (ADR 0033).
