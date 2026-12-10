"use client";

import { Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { FORM_GRID } from "@/components/admin/kit";
import { Alert, Button, Field, IconButton, Modal, Select, TextInput } from "@/components/ui";
import { useStations } from "@/lib/api/catalog";
import { useIdempotencyKey } from "@/lib/api/idempotency";
import { useCreateLocation, useLocations, type NewLocation } from "@/lib/api/inventory";
import type { Locale, Station } from "@/lib/api/types";
import { useErrorText } from "@/lib/errors";
import { can, useSession } from "@/lib/session";
import { PLACE_DEFAULTS, PLACE_TYPES, nextPlaceType, type PlaceType } from "@/lib/setupDefaults";

// Admin > Inventory, "New stock place" (first-time setup step 4, ADR 0034): a place where stock is kept (the main store, the kitchen, the
// display case, …), named in both languages and worked from one station (POST /locations, inventory.manage, the admin). The API had it
// since Phase 2; the web did not, so a new branch had nowhere to put stock. The form proposes the first type the branch has no place of yet,
// with its usual names and station; every field can be changed.

function stationFor(type: PlaceType, stations: readonly Station[]): number | null {
  return stations.find((s) => s.code === PLACE_DEFAULTS[type].station)?.id ?? null;
}

/** The title row's action on Admin > Inventory: shown to whoever may manage places (inventory.manage). */
export function NewPlaceButton() {
  const t = useTranslations("inventory");
  const me = useSession((s) => s.me);
  const [open, setOpen] = useState(false);
  if (!can(me, "inventory.manage")) return null;
  return (
    <>
      <Button variant="secondary" size="md" onClick={() => setOpen(true)}>
        <Plus className="size-[18px]" strokeWidth={2} aria-hidden="true" />
        {t("places.new")}
      </Button>
      {open ? <NewPlaceDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NewPlaceDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("inventory");
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const create = useCreateLocation();
  const idempotency = useIdempotencyKey();
  const places = useLocations();
  const stations = useStations();
  const list = stations.data ?? [];
  const [type, setType] = useState<PlaceType>(() => nextPlaceType((places.data ?? []).map((p) => p.type)));
  const [nameEn, setNameEn] = useState(PLACE_DEFAULTS[type].en);
  const [nameAm, setNameAm] = useState(PLACE_DEFAULTS[type].am);
  const [station, setStation] = useState<number | null | undefined>(undefined);
  const chosenStation = station === undefined ? stationFor(type, list) : station;

  function choose(next: PlaceType) {
    setType(next);
    setNameEn(PLACE_DEFAULTS[next].en);
    setNameAm(PLACE_DEFAULTS[next].am);
    setStation(undefined);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: NewLocation = { name_en: nameEn.trim(), name_am: nameAm.trim(), type, station_id: chosenStation };
    create.mutate(
      { body, idempotencyKey: idempotency.keyFor(body) },
      {
        onSuccess: () => {
          idempotency.done();
          onClose();
        },
        onError: idempotency.failed,
      },
    );
  }

  const fieldError = (field: string) => errorText.field(create.error, field);
  const title = t("places.new");

  return (
    <Modal label={title} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{title}</h2>
          <p className="mt-1 text-[15px] text-neutral-600">{t("places.intro")}</p>
        </div>
        <IconButton label={t("places.close")} variant="ghost" size="md" onClick={onClose}>
          <X className="size-5" strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className={FORM_GRID}>
          <Field label={t("places.type")} error={fieldError("type")}>
            {(props) => (
              <Select {...props} controlSize="md" value={type} onChange={(e) => choose(e.target.value as PlaceType)}>
                {PLACE_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {t(`places.types.${p}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("places.station")} hint={t("places.station_hint")} error={fieldError("station_id")}>
            {(props) => (
              <Select {...props} controlSize="md" value={chosenStation ?? ""} onChange={(e) => setStation(e.target.value === "" ? null : Number(e.target.value))}>
                <option value="">{t("places.no_station")}</option>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {locale === "am" ? s.name_am || s.name_en : s.name_en || s.name_am}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("places.name_en")} error={fieldError("name_en")}>
            {(props) => <TextInput {...props} controlSize="md" lang="en" required maxLength={120} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}
          </Field>
          <Field label={t("places.name_am")} error={fieldError("name_am")}>
            {(props) => <TextInput {...props} controlSize="md" lang="am" required maxLength={120} value={nameAm} onChange={(e) => setNameAm(e.target.value)} />}
          </Field>
        </div>
        {create.isError ? <Alert>{errorText.message(create.error)}</Alert> : null}
        <div className="flex flex-wrap gap-2.5">
          <Button type="submit" size="md" loading={create.isPending} disabled={nameEn.trim() === "" || nameAm.trim() === ""}>
            {t("places.add")}
          </Button>
          <Button type="button" variant="secondary" size="md" onClick={onClose}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
