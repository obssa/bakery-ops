# ADR 0033: Device tiers and tablet-first stations

- Status: **accepted** (phase-6/responsive-foundations, 2026-12-04)
- Date: 2026-12-04
- Phase: 6

## Context

On 2026-12-04 Ramin said most of Bakery Ops is not mobile friendly, even on his large phone. He asked that every page work on small
phones and look great on tablets. He also asked that the platform feel made for tablets, because most staff will use one.

The web app had one layout switch, Tailwind's `lg` at 1024 px, mirrored in JS by `lib/useWide.ts`. That caused four problems:

- **Tablet portrait.** A tablet held upright (768 to 834 px) got the phone layout:
  - The pad's order sat under the whole menu.
  - The kitchen display had three columns of about 210 px.
- **Tablet landscape.** A tablet on its side (1024 px) got the admin's 264 px sidebar, which left less room for content than portrait.
- **Tables.** Every admin table forced a minimum width of 640 to 1100 px inside a box that scrolls sideways, and none had a narrow shape.
- **The page around the screens.** The page had:
  - no viewport settings
  - no web app manifest
  - no safe-area handling
  - no screen wake lock
  - dialogs that neither locked the page behind them nor kept the focus inside

## Decision

1. **Four device tiers, one definition.**

   | Tier | Width | CSS |
   |---|---|---|
   | phone | under 600 px | (base) |
   | tablet portrait | 600 to 1023 px | `tab:` |
   | tablet landscape | 1024 to 1365 px | `lg:` |
   | desktop | 1366 px and up | `desk:` |

   - `tab` and `desk` are new breakpoints in `globals.css`. Tailwind's own `sm`, `md` and `xl` stay for the screens that already use them.
   - In JS, `lib/useLayout.ts` answers the same tiers, for behaviour only: a sheet or a side panel, one lane or three. The layout itself is CSS, so nothing flashes before hydration.
2. **Content takes its shape from its own room.** A table, a panel or a grid inside the content uses container queries (`@container`, built into Tailwind 4), not the window's width. A tablet on its side with a rail beside the content, and a tablet held upright without one, both get the shape that fits.
3. **Touch is the default for size.**
   - On a touch screen (`pointer-coarse:`), every control is at least 44 px. Section tabs and segments are 40 px with a mouse.
   - Station screens use 48 px or more.
   - On a touch screen, a field is at least 16 px, so a phone never zooms in on focus.
   - A tap is never held back for a double-tap zoom (`touch-action: manipulation`).
4. **The page is a phone's and a tablet's page.**
   - **Viewport:** the device's width, `viewport-fit=cover` with the safe-area utilities (`pt-safe`, `pb-safe`, `px-safe`), and `interactive-widget=resizes-content`, so the on-screen keyboard shrinks the layout instead of covering it. Zoom is never limited.
   - **Install as an app:** `public/manifest.webmanifest` installs the app from the browser, opening standalone in either orientation with the app's own icon.
   - **Full screen:** the person's menu offers "Full screen" on a touch screen whose browser supports it.
5. **Layers behave on touch.** A dialog is a bottom sheet on a phone and a centred card from 600 px. While a dialog or a drawer is open:
   - the page behind does not scroll
   - Tab stays inside it
   - a field that takes the focus is scrolled above the keyboard (`lib/layers.ts`)
6. **Wall screens stay on.** The kitchen and bar displays and the production board hold a screen wake lock while open (`lib/useWakeLock.ts`). Where the browser has no such API, nothing changes.
7. **Proof.** `e2e/p6/screens-responsive.spec.ts` opens every page of the access table (ADR 0027) as the demo admin:
   - **Widths:** phone 360 and 390 (English and Amharic), tablet 768, 820, 1024, 1180 and 1366 (touch), and desktop 1440.
   - **Fails:** whenever the page scrolls sideways, naming the elements that stick out.
   - **Records:** touch targets under 44 px, and saves every page at 390 and 820 for review.

## Consequences

- Each screen moves onto the tiers in its own PR:
  1. the frames (the admin rail, the sticky station bar)
  2. the table kit's narrow and medium shapes, then each admin section
  3. the station screens: the pad's and till's order dock, the kitchen display's and production board's lanes, the count cards
- `useWide` stays until its last user moves to `useLayout`.
- The touch-target report becomes a failure once the sections are done.
- A new page joins the responsive sweep by being added to `ROUTES`, which the role-navigation drift guard already requires.
