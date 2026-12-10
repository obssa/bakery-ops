"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { EmptyRow, Notice, SearchBox, TableCard, Toolbar, ToolbarSelect } from "@/components/admin/kit";
import { Alert, Button, Chip, PageHeader, TextInput } from "@/components/ui";
import { useStations } from "@/lib/api/catalog";
import { ApiError } from "@/lib/api/client";
import { useItems, useUnits } from "@/lib/api/hooks";
import { useKeyRing } from "@/lib/api/idempotency";
import { useLocations, useStock } from "@/lib/api/inventory";
import { isQuantityText } from "@/lib/decimal";
import { useErrorText } from "@/lib/errors";
import { baseUnitOf, bought, openingDelta, stocked } from "@/lib/openingStock";
import { authed } from "@/lib/session";
import { useUnitText } from "@/lib/useUnitText";
import { InventoryNav, QueryBox, qty, useNamer } from "./shared";

// Admin > Inventory > Opening stock (first-time setup step 9, ADR 0034): what is already on the shelves of one place on the day the bakery
// starts using Bakery Ops, and what it cost. The admin types what they count now, in the item's base unit; the screen writes the difference
// from what the ledger holds as one count_adjustment per item (POST /stock/movements, inventory.adjust, a client_uuid so a lost answer is
// replayed, never doubled) and, for a bought item, its opening cost (POST /inventory/costs/{item}/opening: once per item, a 409
// inventory.cost.exists after that is shown as "already costed", not as a failure). Counting again later writes only the new difference, so
// the page can be used twice without doubling the stock. Products made to order hold no stock and are not listed.
//
// The ledger's shift rule (ADR 0013, on live): stock at a place whose station runs shifts changes only while a shift is open there. So the
// page says so when such a place is chosen, and the guide's way is the store first (it runs no shifts), then a transfer to each station.

type LineState = { kind: "saved" } | { kind: "cost_exists" } | { kind: "error"; message: string };

interface Entry {
  counted: string;
  cost: string;
}

export function OpeningStockScreen({ titleAm }: { titleAm?: string }) {
  const t = useTranslations("inventory");
  const locations = useLocations();
  const [place, setPlace] = useState<number | null>(null);
  const places = locations.data ?? [];
  const chosen = place ?? (places.find((p) => p.type === "store") ?? places[0])?.id ?? null;

  return (
    <>
      <PageHeader title={t("opening.title")} intro={t("opening.intro")} twin={titleAm ? { text: titleAm, lang: "am" } : undefined} />
      <div className="flex flex-col gap-6">
        <InventoryNav />
        <Notice tone="blue">{t("opening.how")}</Notice>
        <QueryBox query={locations}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="text-[15px] text-neutral-600">{t("opening.no_places")}</p>
            ) : (
              <OpeningLines key={chosen ?? 0} placeId={chosen} onPlace={setPlace} />
            )
          }
        </QueryBox>
      </div>
    </>
  );
}

function OpeningLines({ placeId, onPlace }: { placeId: number | null; onPlace: (id: number) => void }) {
  const unitText = useUnitText();
  const t = useTranslations("inventory");
  const errorText = useErrorText();
  const name = useNamer();
  const client = useQueryClient();
  const ring = useKeyRing();
  const locations = useLocations();
  const items = useItems(null);
  const units = useUnits();
  const stock = useStock(placeId);
  const stations = useStations();
  const place = (locations.data ?? []).find((p) => p.id === placeId) ?? null;
  const shiftStation = place?.station_id ? ((stations.data ?? []).find((s) => s.id === place.station_id && s.tracks_shifts) ?? null) : null;
  const [search, setSearch] = useState("");
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const [states, setStates] = useState<Record<number, LineState>>({});
  const [saving, setSaving] = useState(false);

  const onHand = useMemo(() => new Map((stock.data ?? []).map((line) => [line.item_id, line.on_hand])), [stock.data]);
  const list = useMemo(() => (items.data ?? []).filter(stocked).sort((a, b) => (a.kind === b.kind ? name(a).localeCompare(name(b)) : a.kind === "ingredient" ? -1 : 1)), [items.data, name]);
  const needle = search.trim().toLowerCase();
  const shown = list.filter((item) => !needle || `${item.name_en} ${item.name_am}`.toLowerCase().includes(needle));

  function entry(id: number): Entry {
    return entries[id] ?? { counted: "", cost: "" };
  }
  function set(id: number, change: Partial<Entry>) {
    setEntries((current) => ({ ...current, [id]: { ...entry(id), ...change } }));
    setStates((current) => {
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  }

  const ready = list.filter((item) => {
    const e = entry(item.id);
    const countedOk = e.counted.trim() === "" || isQuantityText(e.counted);
    const costOk = e.cost.trim() === "" || isQuantityText(e.cost);
    return countedOk && costOk && (e.counted.trim() !== "" || (bought(item) && e.cost.trim() !== ""));
  });
  const invalid = list.some((item) => {
    const e = entry(item.id);
    return (e.counted.trim() !== "" && !isQuantityText(e.counted)) || (e.cost.trim() !== "" && !isQuantityText(e.cost));
  });

  async function save() {
    if (placeId === null || !units.data) return;
    setSaving(true);
    const note = t("opening.note");
    for (const item of ready) {
      const e = entry(item.id);
      const base = baseUnitOf(item, units.data);
      if (!base) continue;
      let state: LineState = { kind: "saved" };
      try {
        if (e.counted.trim() !== "") {
          const delta = openingDelta(e.counted, onHand.get(item.id) ?? "0");
          if (delta !== null) {
            const slot = `move:${item.id}:${placeId}:${delta}`;
            const key = ring.keyFor(slot);
            try {
              await authed("/stock/movements", {
                method: "POST",
                body: { item_id: item.id, location_id: placeId, reason: "count_adjustment", qty: delta, unit_id: base.id, client_uuid: key, note },
                idempotencyKey: key,
              });
              ring.done(slot);
            } catch (error) {
              ring.failed(slot, error);
              throw error;
            }
          }
        }
        if (bought(item) && e.cost.trim() !== "") {
          const slot = `cost:${item.id}:${e.cost.trim()}`;
          try {
            await authed(`/inventory/costs/${item.id}/opening`, { method: "POST", body: { unit_cost: e.cost.trim(), unit_id: base.id }, idempotencyKey: ring.keyFor(slot) });
            ring.done(slot);
          } catch (error) {
            ring.failed(slot, error);
            if (error instanceof ApiError && error.key === "inventory.cost.exists") state = { kind: "cost_exists" };
            else throw error;
          }
        }
      } catch (error) {
        state = { kind: "error", message: errorText.message(error) };
      }
      setStates((current) => ({ ...current, [item.id]: state }));
      if (state.kind !== "error") setEntries((current) => ({ ...current, [item.id]: { counted: "", cost: "" } }));
    }
    await client.invalidateQueries({ queryKey: ["inv"] });
    setSaving(false);
  }

  const savedCount = Object.values(states).filter((s) => s.kind !== "error").length;
  const failedCount = Object.values(states).filter((s) => s.kind === "error").length;

  return (
    <div className="flex flex-col gap-4">
      <Toolbar>
        <ToolbarSelect label={t("stock.location")} showLabel value={placeId ?? ""} onChange={(event) => onPlace(Number(event.target.value))}>
          {(locations.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {name(p)}
            </option>
          ))}
        </ToolbarSelect>
        <SearchBox label={t("stock.find_item")} placeholder={t("stock.find_item")} value={search} onChange={setSearch} clearLabel={t("stock.clear_search")} />
      </Toolbar>
      {shiftStation ? <Notice>{t("opening.shift_place", { station: name(shiftStation) })}</Notice> : null}
      <QueryBox query={items}>
        {() => (
          <TableCard caption={t("opening.table")} title={t("opening.table")} minWidth="min-w-[900px]">
            <thead>
              <tr>
                <th scope="col">{t("stock.col_item")}</th>
                <th scope="col" className="text-right">
                  {t("opening.col_on_hand")}
                </th>
                <th scope="col">{t("opening.col_counted")}</th>
                <th scope="col">{t("opening.col_cost")}</th>
                <th scope="col">{t("opening.col_result")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <EmptyRow span={5}>{list.length === 0 ? t("opening.no_items") : t("stock.none")}</EmptyRow>
              ) : (
                shown.map((item) => {
                  const base = units.data ? baseUnitOf(item, units.data) : null;
                  const unit = unitText(base?.code ?? item.base_unit_code ?? item.unit_code);
                  const e = entry(item.id);
                  const state = states[item.id];
                  return (
                    <tr key={item.id}>
                      <th scope="row" className="font-semibold text-neutral-900">
                        {name(item)}
                        <span className="block text-[13px] font-normal text-neutral-600">{item.kind === "ingredient" ? t("opening.ingredient") : t("opening.product")}</span>
                      </th>
                      <td className="whitespace-nowrap text-right tabular-nums text-neutral-700">{qty(onHand.get(item.id) ?? "0", unit)}</td>
                      <td>
                        <span className="flex items-center gap-2">
                          <TextInput
                            controlSize="md"
                            inputMode="decimal"
                            enterKeyHint="next"
                            className="w-32"
                            aria-label={t("opening.counted_named", { name: name(item), unit })}
                            aria-invalid={e.counted.trim() !== "" && !isQuantityText(e.counted)}
                            value={e.counted}
                            onChange={(event) => set(item.id, { counted: event.target.value })}
                          />
                          <span className="text-[14px] text-neutral-600" translate="no">
                            {unit}
                          </span>
                        </span>
                      </td>
                      <td>
                        {bought(item) ? (
                          <span className="flex items-center gap-2">
                            <TextInput
                              controlSize="md"
                              inputMode="decimal"
                              enterKeyHint="next"
                              className="w-32"
                              aria-label={t("opening.cost_named", { name: name(item), unit })}
                              aria-invalid={e.cost.trim() !== "" && !isQuantityText(e.cost)}
                              value={e.cost}
                              onChange={(event) => set(item.id, { cost: event.target.value })}
                            />
                            <span className="whitespace-nowrap text-[14px] text-neutral-600">{t("opening.per_unit", { unit })}</span>
                          </span>
                        ) : (
                          <span className="text-[14px] text-neutral-600">{t("opening.cost_from_recipe")}</span>
                        )}
                      </td>
                      <td>
                        {state?.kind === "saved" ? (
                          <Chip tone="positive" dot>
                            {t("opening.saved")}
                          </Chip>
                        ) : state?.kind === "cost_exists" ? (
                          <Chip tone="blue">{t("opening.cost_exists")}</Chip>
                        ) : state?.kind === "error" ? (
                          <span role="alert" className="text-[13px] font-medium text-red-700">
                            {state.message}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </TableCard>
        )}
      </QueryBox>
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white/95 px-1 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <Button size="md" loading={saving} disabled={saving || invalid || ready.length === 0 || placeId === null} onClick={() => void save()}>
          {t("opening.save", { count: ready.length })}
        </Button>
        <p className="text-[14px] text-neutral-600" role="status">
          {saving ? t("opening.saving") : savedCount > 0 || failedCount > 0 ? t("opening.result", { saved: savedCount, failed: failedCount }) : invalid ? t("opening.invalid") : null}
        </p>
      </div>
      {failedCount > 0 ? <Alert>{t("opening.some_failed")}</Alert> : null}
    </div>
  );
}
