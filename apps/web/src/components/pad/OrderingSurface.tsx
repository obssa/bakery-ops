"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { addToCart, cartFrom, cartTotal, emptyCart, newOrderOf, orderLinesOf, restoresInto, useCarts, type Cart as CartState } from "@/lib/cart";
import { useErrorText } from "@/lib/errors";
import { useKeyboardReveal, useScrollLock } from "@/lib/layers";
import { useLayout } from "@/lib/useLayout";
import type { Menu } from "@/lib/api/types";
import type { FeedSnapshot } from "@/lib/live/feed";
import { cancelWaits } from "@/lib/outbox/logic";
import { queueCancelOrder, queuePadSend, queueReplaceLines, queueSendExisting, useOutbox } from "@/lib/outbox/store";
import { focusRing } from "../styles";
import { Cart, unitsOf } from "./Cart";
import { MenuPanel } from "./MenuPanel";
import { OrderHead, TablesSheet } from "./TablesPanel";

// The ordering surface shared by the waiter pad and the cashier till (fresh-counter.md 3.2 and the Pad board, step 6.3a), for one person's
// cart (the waiter who unlocked the pad, or the signed-in cashier): the menu on the left, filling the width, and the 368 px white order
// panel on the right (300 to 380 px, with the window), with what the order is for at its head ("Change" opens the "Tables" sheet: dine-in or takeaway, the table grid),
// then the cart with its Send button. Sending goes through the outbox;
// what the API answers is put back on the cart by `usePadOutcomes` (outcomes.ts), which the hosting screen mounts once.
//
// `fill` (the pad, in the shell's `fill` frame): from 1024 px the two zones hold the window's height, the menu scrolls under its search and
// chips and the panel's lines scroll above its footer, so Send is always in reach. Without `fill` (the till) the panel sticks beside the
// menu as the page scrolls. Below 1024 px (a tablet held upright, a phone), either way, the order is a dock at the window's bottom that
// opens the panel as a sheet (ADR 0033).

const EMPTY: CartState = emptyCart();

const ORDER_PANEL_ID = "order-panel";

export function OrderingSurface({
  userId,
  menu,
  onSendStarted,
  fill = false,
  tablesOpen,
  onTablesOpen,
}: {
  /** whose cart this is: the acting waiter on the pad, the signed-in cashier on the till */
  userId: number;
  menu: FeedSnapshot<Menu | null> | null;
  /** the host clears its "Order sent" notice when a new send starts */
  onSendStarted: () => void;
  /** the zones hold the window's height and scroll on their own (the pad, in the shell's `fill` frame) */
  fill?: boolean;
  /** the "Tables" sheet, when the host opens it too (the pad's top bar "Tables"); else the surface keeps it */
  tablesOpen?: boolean;
  onTablesOpen?: (open: boolean) => void;
}) {
  const t = useTranslations("pad");
  const errorText = useErrorText();

  const stored = useCarts((s) => s.carts[userId]);
  const cart = stored ?? EMPTY;
  const update = useCarts((s) => s.update);
  const act = useCallback((change: (cart: CartState) => CartState) => update(userId, change), [update, userId]);

  // the conflict tray's "Edit and resend" (step 5.2c): the refused order comes back into this person's cart once the menu is here, unless
  // the cart already holds another order (that one is sent or cleared first), and only into the cart of the waiter it was queued for: while
  // another waiter has the pad it waits, and the panel says whose it is (ADR 0029)
  const restore = useCarts((s) => s.restore);
  const menuItems = menu?.loaded ? menu.state?.items : undefined;
  const othersRestore = restore && !restoresInto(restore, userId) ? restore : null;
  useEffect(() => {
    if (!restore || !menuItems) return;
    if (!restoresInto(restore, userId)) return;
    const current = useCarts.getState().carts[userId];
    if (current && current.lines.length > 0 && current.orderUuid !== restore.source.orderUuid) return;
    const restored = cartFrom(restore.source, menuItems, restore, restore.resolves);
    useCarts.setState((s) => ({ restore: null, carts: { ...s.carts, [userId]: restored } }));
  }, [restore, menuItems, userId]);

  // the cart's own words for a send that could not be queued (the page's language: the pad is used in one)
  const notQueued = () => ({ key: "pad.send_not_queued", message_en: t("send_not_queued"), message_am: t("send_not_queued") });

  function send() {
    if (cart.sending) return;
    // the new send replaces this order's refused writes in the conflict tray (and the ones this cart was rebuilt from)
    useOutbox.getState().supersede(cart.orderUuid, cart.resolves);
    act((c) => ({ ...c, sending: true, shortfall: [], lineErrors: {}, error: null, resolves: [] }));
    onSendStarted();
    let queued;
    if (cart.serverOrderId === null) {
      queued = queuePadSend(newOrderOf(cart));
    } else {
      const replaced = queueReplaceLines(cart.serverOrderId, cart.orderUuid, orderLinesOf(cart));
      queued = replaced ? queueSendExisting(cart.serverOrderId, cart.orderUuid, replaced.id) : null;
    }
    // nothing was queued (the account signed out under the pad): no answer will ever come to end "Sending", so the cart says so now and
    // can be sent again once someone is signed in
    if (!queued) act((c) => ({ ...c, sending: false, error: notQueued() }));
  }

  function clear() {
    if (cart.serverOrderId !== null) {
      // the API holds it open: cancel it there too (an unsent order, nothing reserved). One cancel per order: a second tap while the first
      // waits would be refused (the order is cancelled already) and land in the conflict tray as a false refusal
      if (cancelWaits(useOutbox.getState().items, cart.serverOrderId)) return;
      queueCancelOrder(cart.serverOrderId, cart.orderUuid);
      return;
    }
    useCarts.getState().reset(userId);
  }

  const items = menu?.state?.items;
  const currency = items?.[0]?.currency ?? "ETB";
  const menuError = menu?.error ? t("stale") : null;

  const [ownSheet, setOwnSheet] = useState(false);
  // the order sheet below 1024 px (above): open while the person looks at the order; it closes when the order is sent or emptied, on Escape
  // and on a tap beside it, and the page behind does not scroll while it is open
  const [expanded, setExpanded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const layout = useLayout();
  const sheetMode = expanded && (layout === "phone" || layout === "tabletPortrait");
  useScrollLock(sheetMode);
  useKeyboardReveal(panelRef, sheetMode);
  const empty = cart.lines.length === 0;
  useEffect(() => {
    if (empty) setExpanded(false);
  }, [empty]);
  useEffect(() => {
    if (!sheetMode) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetMode]);
  const sheetOpen = tablesOpen ?? ownSheet;
  const setSheet = onTablesOpen ?? setOwnSheet;
  const locked = cart.serverOrderId !== null || cart.sending;

  const panel = (
    <>
      {othersRestore ? (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[15px] text-amber-900">
          {othersRestore.owner?.name ? t("restore_other", { name: othersRestore.owner.name }) : t("restore_other_unnamed")}
        </p>
      ) : null}
      <OrderHead type={cart.type} tableId={cart.tableId} locked={locked} sent={cart.serverOrderId !== null} onChange={() => setSheet(true)} />
      <Cart cart={cart} menu={items} categories={menu?.state?.categories} currency={currency} onChange={act} onSend={send} onClear={clear} />
    </>
  );
  const sheet =
    sheetOpen && !locked ? (
      <TablesSheet
        type={cart.type}
        tableId={cart.tableId}
        onType={(type) => act((c) => ({ ...c, type }))}
        onTable={(id) => act((c) => ({ ...c, tableId: id }))}
        onClose={() => setSheet(false)}
      />
    ) : null;
  const menuPanel = (
    <MenuPanel
      menu={menu?.state ?? null}
      loading={!menu?.loaded}
      error={menu?.loaded ? menuError : menu?.error ? errorText.message(menu.error) : null}
      onAdd={(item, extra) => act((c) => addToCart(c, item, extra))}
      sticky={fill}
    />
  );

  // Below 1024 px (a tablet held upright, a phone) the order is a dock at the bottom of the window: what the order holds and its total, always
  // in sight over the menu; a tap opens the whole order panel as a sheet over the menu (its lines, the stepper, Send), and closes it again.
  // From 1024 px the panel is beside the menu, as wide as the window allows (300 to 380 px), and the dock is not drawn. One panel either
  // way: the sheet is the same element with other classes, so nothing in it is mounted again when a tablet turns.
  const panelBox = `flex flex-col gap-3.5 bg-white ${
    expanded
      ? "fixed inset-x-0 bottom-0 z-40 max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-[20px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-float motion-safe:animate-sheet-in"
      : "hidden"
  } lg:static lg:z-auto lg:flex lg:max-h-none lg:animate-none lg:rounded-none lg:shadow-none`;
  const sheetHead = (
    <div className="-mb-1 flex items-center justify-between gap-3 lg:hidden">
      <p className="text-lg font-semibold text-neutral-900">{t("items_count", { count: Number(unitsOf(cart)) })}</p>
      <button
        type="button"
        onClick={() => setExpanded(false)}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-[15px] font-semibold text-neutral-700 hover:bg-neutral-100 ${focusRing}`}
      >
        {t("hide_order")}
        <ChevronDown className="size-5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
  const units = Number(unitsOf(cart));
  const dock = (
    <div className="sticky bottom-0 z-20 -mx-px border-t border-neutral-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-float sm:px-6 lg:hidden">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={ORDER_PANEL_ID}
        onClick={() => setExpanded(true)}
        className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-ink-900 px-5 text-left text-white hover:bg-ink-800 ${focusRing}`}
      >
        <span className="min-w-0">
          <span className="block truncate text-base font-semibold tabular-nums">
            {units > 0 ? `${t("items_count", { count: units })} · ${currency} ${cartTotal(cart)}` : t("dock_empty")}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-base font-semibold">
          {t("view_order")}
          <ChevronUp className="size-5" strokeWidth={2} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
  const scrim = expanded ? <div aria-hidden="true" className="fixed inset-0 z-30 bg-scrim lg:hidden" onClick={() => setExpanded(false)} /> : null;

  if (!fill) {
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_clamp(300px,32vw,380px)]">
        <div className="min-w-0">{menuPanel}</div>
        <div
          id={ORDER_PANEL_ID}
          ref={panelRef}
          className={`${panelBox} lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-hidden lg:rounded-2xl lg:border lg:border-neutral-200 lg:p-5`}
        >
          {sheetHead}
          {panel}
        </div>
        {scrim}
        {dock}
        {sheet}
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_clamp(300px,32vw,380px)]">
      {/* the menu's search and chips stick to the top of this zone and bring their own top padding */}
      <div className="min-w-0 flex-1 px-4 pb-5 sm:px-6 lg:min-h-0 lg:overflow-y-auto">{menuPanel}</div>
      <div id={ORDER_PANEL_ID} ref={panelRef} className={`${panelBox} lg:min-h-0 lg:border-l lg:border-neutral-200 lg:p-5`}>
        {sheetHead}
        {panel}
      </div>
      {scrim}
      {dock}
      {sheet}
    </div>
  );
}
