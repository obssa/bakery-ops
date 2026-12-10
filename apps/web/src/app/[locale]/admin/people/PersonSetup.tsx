"use client";

import { KeyRound, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { CARD, FORM_GRID } from "@/components/admin/kit";
import { Alert, Button, Drawer, Field, IconButton, Modal, Select, Status, TextInput } from "@/components/ui";
import { useCreateStation, usePatchStation } from "@/lib/api/catalog";
import { useReplaceUserStations, useResetShortCode, useUpdateUser, type PersonChanges } from "@/lib/api/hooks";
import { useIdempotencyKey } from "@/lib/api/idempotency";
import { ROLES, type Locale, type NewStation, type Role, type Station, type StationAssignment, type StationCode, type User } from "@/lib/api/types";
import { useErrorText } from "@/lib/errors";
import { useSession } from "@/lib/session";
import { BAKING_STATIONS, STATION_NAMES, freeStationCodes } from "@/lib/setupDefaults";

// The first-time setup's people and stations (help/setup steps 3 and 12, ADR 0034): the API had them since Phase 0 (POST /stations,
// PUT /users/{id}/stations, POST /users/{id}/short-code/reset) and the web did not, so a new branch could not be set up from the screens.
//
// PersonDrawer: one person's details (name, role, language, whether they can sign in), a new password, their work stations (where they work, whether they count stock there, whether they sign off batches there) and their
// pad code (a fresh 4-digit code for the shared waiter pad, shown once: the server keeps only its hash).
// NewStationCard: a station of a code the branch does not have yet, its names filled in both languages from the API's defaults.

const CHECK = "size-5 shrink-0 cursor-pointer accent-ink-900 disabled:cursor-not-allowed";
const CHECK_ROW = "flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-neutral-800";

function stationName(station: { name_en: string; name_am: string }, locale: Locale): string {
  return locale === "am" ? station.name_am || station.name_en : station.name_en || station.name_am;
}

/** The person's assignments as the form edits them: one entry per station they work at. */
function assignmentsOf(user: User): Map<number, StationAssignment> {
  return new Map(user.stations.map((s) => [s.station_id, { station_id: s.station_id, can_count: s.can_count, is_overseer: s.is_overseer }]));
}

export function PersonDrawer({ user, stations, onClose }: { user: User; stations: readonly Station[]; onClose: () => void }) {
  const t = useTranslations("people");
  const title = t("manage_title", { name: user.name });
  return (
    <Drawer label={title} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{user.name}</h2>
          <p className="text-[15px] text-neutral-600">{user.roles.map((r) => t(`roles.${r}`)).join(", ")}</p>
        </div>
        <IconButton label={t("close")} variant="ghost" size="md" onClick={onClose}>
          <X className="size-5" strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <Details user={user} />
      <NewPassword user={user} />
      <WorkStations user={user} stations={stations} />
      <PadCode user={user} />
    </Drawer>
  );
}

const LOCALES: readonly Locale[] = ["en", "am"];

/**
 * The person's name, role, language and whether they can sign in (PATCH /users/{id}, only what changed). The admin's own role and status
 * are not offered here: an admin who demoted or switched themselves off would lock themselves out of this very page.
 */
function Details({ user }: { user: User }) {
  const t = useTranslations("people");
  const tl = useTranslations("locale");
  const errorText = useErrorText();
  const update = useUpdateUser();
  const idempotency = useIdempotencyKey();
  const headingId = useId();
  const self = useSession((s) => s.me?.user.id === user.id);
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.roles[0] ?? "waiter");
  const [locale, setLocale] = useState<Locale>(user.locale);
  const [active, setActive] = useState(user.is_active);
  const [saved, setSaved] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: PersonChanges = {};
    if (name.trim() !== user.name) body.name = name.trim();
    if (!self && role !== (user.roles[0] ?? null)) body.role = role;
    if (locale !== user.locale) body.locale = locale;
    if (!self && active !== user.is_active) body.is_active = active;
    if (Object.keys(body).length === 0) return setSaved(t("details_unchanged"));
    setSaved(null);
    update.mutate(
      { id: user.id, body, idempotencyKey: idempotency.keyFor({ id: user.id, ...body }) },
      {
        onSuccess: (answer) => {
          idempotency.done();
          setSaved(t("details_saved", { name: answer.name }));
        },
        onError: idempotency.failed,
      },
    );
  }

  const fieldError = (field: string) => errorText.field(update.error, field);
  return (
    <section aria-labelledby={headingId} className={`${CARD} p-4`}>
      <h3 id={headingId} className="mb-3 text-[17px] font-semibold text-neutral-900">
        {t("details")}
      </h3>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className={FORM_GRID}>
          <Field label={t("field_name")} error={fieldError("name")}>
            {(props) => <TextInput {...props} controlSize="md" required maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label={t("field_role")} hint={self ? t("own_role_hint") : undefined} error={fieldError("role")}>
            {(props) => (
              <Select {...props} controlSize="md" disabled={self} value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("field_language")} error={fieldError("locale")}>
            {(props) => (
              <Select {...props} controlSize="md" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
                {LOCALES.map((l) => (
                  <option key={l} value={l} lang={l}>
                    {tl(l)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <label className={`${CHECK_ROW} ${self ? "cursor-not-allowed opacity-60" : ""}`}>
          <input type="checkbox" className={CHECK} disabled={self} checked={active} onChange={(event) => setActive(event.target.checked)} />
          {t("can_sign_in")}
        </label>
        {!active && !self ? <p className="-mt-2 text-[14px] text-neutral-600">{t("can_sign_in_off_hint")}</p> : null}
        {update.isError ? <Alert>{errorText.message(update.error)}</Alert> : null}
        <Status>{saved}</Status>
        <Button type="submit" size="md" loading={update.isPending}>
          {t("save_details")}
        </Button>
      </form>
    </section>
  );
}

/** A new password the admin gives the person privately (PATCH /users/{id} with the password; the server keeps only its hash). */
function NewPassword({ user }: { user: User }) {
  const t = useTranslations("people");
  const errorText = useErrorText();
  const update = useUpdateUser();
  const idempotency = useIdempotencyKey();
  const headingId = useId();
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    // the key is made from the user, not the password, so the password never sits in the key ring
    update.mutate(
      { id: user.id, body: { password }, idempotencyKey: idempotency.keyFor({ id: user.id, password: "new", at: password.length }) },
      {
        onSuccess: () => {
          idempotency.done();
          setPassword("");
          setSaved(true);
        },
        onError: idempotency.failed,
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={`${CARD} p-4`}>
      <h3 id={headingId} className="text-[17px] font-semibold text-neutral-900">
        {t("new_password")}
      </h3>
      <p className="mb-3 mt-1 text-[15px] text-neutral-600">{t("new_password_intro")}</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label={t("field_password")} hint={t("password_hint")} error={errorText.field(update.error, "password")}>
          {(props) => (
            <TextInput {...props} controlSize="md" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
        </Field>
        {update.isError ? <Alert>{errorText.message(update.error)}</Alert> : null}
        <Status>{saved ? t("password_set", { name: user.name }) : null}</Status>
        <Button type="submit" variant="secondary" size="md" loading={update.isPending}>
          {t("set_password")}
        </Button>
      </form>
    </section>
  );
}

function WorkStations({ user, stations }: { user: User; stations: readonly Station[] }) {
  const t = useTranslations("people");
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const replace = useReplaceUserStations();
  const idempotency = useIdempotencyKey();
  const headingId = useId();
  const [chosen, setChosen] = useState(() => assignmentsOf(user));
  const [saved, setSaved] = useState(false);

  function update(stationId: number, next: StationAssignment | null) {
    setSaved(false);
    setChosen((current) => {
      const copy = new Map(current);
      if (next) copy.set(stationId, next);
      else copy.delete(stationId);
      return copy;
    });
  }

  function save() {
    const body = { assignments: [...chosen.values()].sort((a, b) => a.station_id - b.station_id) };
    setSaved(false);
    replace.mutate(
      { id: user.id, body, idempotencyKey: idempotency.keyFor({ id: user.id, ...body }) },
      {
        onSuccess: () => {
          idempotency.done();
          setSaved(true);
        },
        onError: idempotency.failed,
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className={`${CARD} space-y-4 p-4`}>
      <div>
        <h3 id={headingId} className="text-[17px] font-semibold text-neutral-900">
          {t("work_stations")}
        </h3>
        <p className="mt-1 text-[15px] text-neutral-600">{t("work_stations_intro")}</p>
      </div>
      {stations.length === 0 ? (
        <p className="text-[15px] text-neutral-600">{t("no_stations_yet")}</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {stations.map((station) => {
            const name = stationName(station, locale);
            const row = chosen.get(station.id) ?? null;
            return (
              <li key={station.id} className="py-1.5">
                <label className={CHECK_ROW}>
                  <input
                    type="checkbox"
                    className={CHECK}
                    checked={row !== null}
                    onChange={(event) => update(station.id, event.target.checked ? { station_id: station.id, can_count: true, is_overseer: false } : null)}
                  />
                  <span className="font-semibold">{t("works_at", { station: name })}</span>
                </label>
                {row ? (
                  <div className="ms-8 flex flex-col">
                    <label className={CHECK_ROW}>
                      <input type="checkbox" className={CHECK} checked={row.can_count} onChange={(event) => update(station.id, { ...row, can_count: event.target.checked })} />
                      {t("can_count_here")}
                    </label>
                    {station.requires_overseer ? (
                      <label className={CHECK_ROW}>
                        <input type="checkbox" className={CHECK} checked={row.is_overseer} onChange={(event) => update(station.id, { ...row, is_overseer: event.target.checked })} />
                        {t("oversees_here")}
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {replace.isError ? <Alert>{errorText.message(replace.error)}</Alert> : null}
      <Status>{saved ? t("work_stations_saved", { name: user.name }) : null}</Status>
      {stations.length > 0 ? (
        <Button size="md" loading={replace.isPending} onClick={save}>
          {t("save_work_stations")}
        </Button>
      ) : null}
    </section>
  );
}

function PadCode({ user }: { user: User }) {
  const t = useTranslations("people");
  const errorText = useErrorText();
  const reset = useResetShortCode();
  const idempotency = useIdempotencyKey();
  const headingId = useId();
  const [code, setCode] = useState<string | null>(null);

  function make() {
    setCode(null);
    reset.mutate(
      { id: user.id, idempotencyKey: idempotency.keyFor({ id: user.id, reset: true }) },
      {
        onSuccess: (answer) => {
          idempotency.done();
          setCode(answer.short_code);
        },
        onError: idempotency.failed,
      },
    );
  }

  const has = user.has_short_code || code !== null;
  return (
    <section aria-labelledby={headingId} className={`${CARD} space-y-4 p-4`}>
      <div>
        <h3 id={headingId} className="text-[17px] font-semibold text-neutral-900">
          {t("pad_code")}
        </h3>
        <p className="mt-1 text-[15px] text-neutral-600">{t("pad_code_intro")}</p>
        {user.roles.some((role) => role === "admin" || role === "manager") ? <p className="mt-1 text-[15px] text-neutral-600">{t("pad_code_pin_hint")}</p> : null}
      </div>
      {code ? (
        <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50 p-4" role="status">
          <p className="text-[15px] font-semibold text-neutral-900">{t("pad_code_new", { name: user.name })}</p>
          <p className="font-mono text-4xl font-bold tracking-[0.4em] text-neutral-900 tabular-nums" translate="no" data-testid="new-pad-code">
            {code}
          </p>
          <p className="text-[14px] text-neutral-700">{t("pad_code_once")}</p>
        </div>
      ) : (
        <p className="text-[15px] text-neutral-700">{has ? t("pad_code_set") : t("pad_code_none")}</p>
      )}
      {reset.isError ? <Alert>{errorText.message(reset.error)}</Alert> : null}
      <Button variant={has ? "secondary" : "primary"} size="md" loading={reset.isPending} onClick={make}>
        <KeyRound className="size-[18px]" strokeWidth={2} aria-hidden="true" />
        {has ? t("pad_code_replace") : t("pad_code_make")}
      </Button>
      {has && !code ? <p className="text-[13px] text-neutral-600">{t("pad_code_replace_hint")}</p> : null}
    </section>
  );
}

/**
 * A station's names and whether it runs shifts (PATCH /stations/{id}; its code never changes). Switching shifts off leaves the station's
 * counts as they are; from then on it starts no shift and needs no template.
 */
export function EditStationModal({ station, onClose, onSaved }: { station: Station; onClose: () => void; onSaved: (name: string) => void }) {
  const t = useTranslations("people");
  const errorText = useErrorText();
  const patch = usePatchStation();
  const idempotency = useIdempotencyKey();
  const [nameEn, setNameEn] = useState(station.name_en);
  const [nameAm, setNameAm] = useState(station.name_am);
  const [tracks, setTracks] = useState(station.tracks_shifts);
  const title = t("edit_station_title", { name: station.name_en });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body: { name_en?: string; name_am?: string; tracks_shifts?: boolean } = {};
    if (nameEn.trim() !== station.name_en) body.name_en = nameEn.trim();
    if (nameAm.trim() !== station.name_am) body.name_am = nameAm.trim();
    if (tracks !== station.tracks_shifts) body.tracks_shifts = tracks;
    if (Object.keys(body).length === 0) return onClose();
    patch.mutate(
      { id: station.id, body, idempotencyKey: idempotency.keyFor({ id: station.id, ...body }) },
      {
        onSuccess: () => {
          idempotency.done();
          onSaved(nameEn.trim());
          onClose();
        },
        onError: idempotency.failed,
      },
    );
  }

  return (
    <Modal label={title} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-neutral-900">{title}</h2>
        <IconButton label={t("close")} variant="ghost" size="md" onClick={onClose}>
          <X className="size-5" strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <form onSubmit={onSubmit} className="mt-4 space-y-4">
        <Field label={t("field_name_en")} error={errorText.field(patch.error, "name_en")}>
          {(props) => <TextInput {...props} controlSize="md" lang="en" required maxLength={120} autoComplete="off" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}
        </Field>
        <Field label={t("field_name_am")} error={errorText.field(patch.error, "name_am")}>
          {(props) => <TextInput {...props} controlSize="md" lang="am" required maxLength={120} autoComplete="off" value={nameAm} onChange={(e) => setNameAm(e.target.value)} />}
        </Field>
        <label className={CHECK_ROW}>
          <input type="checkbox" className={CHECK} checked={tracks} onChange={(event) => setTracks(event.target.checked)} />
          {t("tracks_shifts")}
        </label>
        {patch.isError ? <Alert>{errorText.message(patch.error)}</Alert> : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="md" loading={patch.isPending}>
            {t("save_station")}
          </Button>
          <Button type="button" variant="secondary" size="md" onClick={onClose}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** A station of a code the branch does not have yet: a white card under the stations, as the People page's other forms are. */
export function NewStationCard({ stations }: { stations: readonly Station[] }) {
  const t = useTranslations("people");
  const errorText = useErrorText();
  const create = useCreateStation();
  const idempotency = useIdempotencyKey();
  const headingId = useId();
  const free = freeStationCodes(stations.map((s) => s.code));
  const first = free[0] ?? null;
  const [code, setCode] = useState<StationCode | null>(first);
  const [nameEn, setNameEn] = useState(first ? STATION_NAMES[first].en : "");
  const [nameAm, setNameAm] = useState(first ? STATION_NAMES[first].am : "");
  const [shifts, setShifts] = useState(first !== "store");
  const [overseer, setOverseer] = useState(first ? BAKING_STATIONS.includes(first) : false);
  const [created, setCreated] = useState<string | null>(null);

  function choose(next: StationCode | null) {
    setCode(next);
    if (!next) return;
    setNameEn(STATION_NAMES[next].en);
    setNameAm(STATION_NAMES[next].am);
    setShifts(next !== "store");
    setOverseer(BAKING_STATIONS.includes(next));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code) return;
    const body: NewStation = { code, name_en: nameEn.trim(), name_am: nameAm.trim(), requires_overseer: overseer, tracks_shifts: shifts, sort: stations.length + 1 };
    setCreated(null);
    create.mutate(
      { body, idempotencyKey: idempotency.keyFor(body) },
      {
        onSuccess: (station) => {
          idempotency.done();
          setCreated(station.name_en);
          choose(free.find((c) => c !== code) ?? null);
        },
        onError: idempotency.failed,
      },
    );
  }

  const fieldError = (field: string) => errorText.field(create.error, field);

  return (
    <section aria-labelledby={headingId} className={`${CARD} p-5`}>
      <h2 id={headingId} className="text-[17px] font-semibold text-neutral-900">
        {t("new_station")}
      </h2>
      <p className="mb-4 mt-1 text-[15px] text-neutral-600">{t("new_station_intro")}</p>
      <Status>{created ? t("station_created", { name: created }) : null}</Status>
      {!code ? (
        <p className="text-[15px] text-neutral-700">{t("all_stations_made")}</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className={FORM_GRID}>
            <Field label={t("field_station_kind")} hint={t("field_station_kind_hint")} error={fieldError("code")}>
              {(props) => (
                <Select {...props} controlSize="md" value={code} onChange={(e) => choose(e.target.value as StationCode)}>
                  {free.map((c) => (
                    <option key={c} value={c}>
                      {t(`station_codes.${c}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="hidden lg:block" aria-hidden="true" />
            <Field label={t("field_name_en")} error={fieldError("name_en")}>
              {(props) => <TextInput {...props} controlSize="md" lang="en" required maxLength={120} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />}
            </Field>
            <Field label={t("field_name_am")} error={fieldError("name_am")}>
              {(props) => <TextInput {...props} controlSize="md" lang="am" required maxLength={120} value={nameAm} onChange={(e) => setNameAm(e.target.value)} />}
            </Field>
          </div>
          <div className="flex flex-col">
            <label className={CHECK_ROW}>
              <input type="checkbox" className={CHECK} checked={shifts} onChange={(e) => setShifts(e.target.checked)} />
              {t("tracks_shifts")}
            </label>
            <label className={CHECK_ROW}>
              <input type="checkbox" className={CHECK} checked={overseer} onChange={(e) => setOverseer(e.target.checked)} />
              {t("needs_overseer")}
            </label>
          </div>
          {create.isError ? <Alert>{errorText.message(create.error)}</Alert> : null}
          <Button type="submit" size="md" loading={create.isPending} disabled={nameEn.trim() === "" || nameAm.trim() === ""}>
            {t("add_station")}
          </Button>
        </form>
      )}
    </section>
  );
}
