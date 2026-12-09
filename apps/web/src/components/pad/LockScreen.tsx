"use client";

import { ArrowLeft, LockKeyhole } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { lockEndsAt, lockedSecondsOf, lockMinutesLeft, useActing } from "@/lib/acting";
import { useClearPadLock, usePadPeople } from "@/lib/api/hooks";
import { useIdempotencyKey } from "@/lib/api/idempotency";
import type { PadPerson } from "@/lib/api/types";
import { useErrorText } from "@/lib/errors";
import { Alert, Button, Field, Modal, Status, TextInput } from "../ui";
import { focusRing } from "../styles";

// The pad when nobody has it (fresh-counter.md 3.1's keypad, placed here by phase-6 plan 10.2 Q1), in two steps since the owner's decision
// of 2026-12-10 (ADR 0035):
// 1. "Who are you?": a big button per person of the branch who holds a pad code (GET /short-code/people); a locked person's button says so.
// 2. The keypad, headed with the chosen name: a 3 x 4 keypad of 72 px keys takes the short code (4 to 6 digits), shown as dots, never as
//    digits, and sends it with the person's id, so a wrong code counts against that person only. Five wrong codes lock that person (the API
//    answers 423 with the seconds left), never the tablet: the others still unlock it. A locked person sees how long the lock runs and "A
//    manager can clear it", a dialog where a manager's or the admin's PIN lifts the lock (POST /short-code/clear-lock), back to the keypad.
// Nothing of the last waiter is shown here, only why the pad locked.

const MAX_DIGITS = 6;
const MIN_DIGITS = 4;
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const PIN = /^\d{4,6}$/;

// 72 px keys (fresh-counter.md 3.1), the digits at 28 px
const key = `inline-flex h-18 items-center justify-center rounded-2xl border border-neutral-200 bg-white font-semibold text-neutral-900 hover:bg-neutral-50 active:bg-neutral-100 disabled:cursor-not-allowed disabled:text-neutral-400 motion-safe:transition-colors motion-safe:duration-150 ${focusRing}`;
const digitKey = `${key} text-[28px] tabular-nums`;
// a name to pick: 64 px tall (above the 44 px floor of a station target), the whole cell wide
const personKey = `flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-2 text-center text-lg font-semibold motion-safe:transition-colors motion-safe:duration-150 ${focusRing}`;

/** What the pad knows of a lock newer than the last read of the names: a 423 just now, or a clear. */
interface Seen {
  /** device clock instant the lock ends (0: not locked) */
  end: number;
  /** device clock instant this was learnt */
  at: number;
}

export function LockScreen() {
  const t = useTranslations("pad");
  const errorText = useErrorText();
  const lockedBy = useActing((s) => s.lockedBy);
  const people = usePadPeople();
  const [picked, setPicked] = useState<PadPerson | null>(null);
  const [seen, setSeen] = useState<Record<number, Seen>>({});
  const [cleared, setCleared] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // the minutes left and the locks that run out move on by themselves
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  const readAt = people.dataUpdatedAt;
  const endOf = useCallback(
    (person: PadPerson): number => {
      const own = seen[person.id];
      return own !== undefined && own.at >= readAt ? own.end : lockEndsAt(person.locked_seconds, readAt);
    },
    [seen, readAt],
  );
  const learn = useCallback((id: number, end: number) => {
    const at = Date.now();
    setSeen((current) => ({ ...current, [id]: { end, at } }));
    setNow(at);
  }, []);

  // the chosen person as the last read of the names has them (the list is read again while the pad stays locked)
  const person = picked === null ? null : (people.data?.find((p) => p.id === picked.id) ?? picked);
  const minutes = person === null ? 0 : lockMinutesLeft(endOf(person), now);

  const pick = (next: PadPerson) => {
    setCleared(false);
    setPicked(next);
  };
  const back = () => {
    setCleared(false);
    setPicked(null);
  };

  return (
    <section
      aria-labelledby="pad-lock-title"
      className={`mx-auto w-full space-y-5 rounded-[20px] border border-neutral-200 bg-white p-6 sm:p-8 ${person === null ? "max-w-2xl" : "max-w-sm"}`}
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
          <LockKeyhole className="size-6" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h2 id="pad-lock-title" className="text-2xl font-bold tracking-tight text-neutral-900">
          {person === null ? t("who_title") : t("enter_code_for", { name: person.name })}
        </h2>
        {person === null ? <p className="text-[15px] text-neutral-600">{t("who_hint")}</p> : null}
      </div>
      {lockedBy === "idle" || lockedBy === "expired" ? (
        <p role="status" className="rounded-xl bg-neutral-100 px-4 py-3 text-center text-[15px] text-neutral-700">
          {lockedBy === "idle" ? t("lock_idle") : t("lock_expired")}
        </p>
      ) : null}
      {person === null ? (
        <People
          people={people.data}
          loading={people.isPending}
          error={people.isError && people.data === undefined ? errorText.message(people.error) : null}
          onRetry={() => void people.refetch()}
          lockedNow={(p) => lockMinutesLeft(endOf(p), now) > 0}
          onPick={pick}
        />
      ) : (
        <>
          {cleared ? <Status>{t("cleared")}</Status> : null}
          {minutes > 0 ? (
            <Locked
              key={`locked-${person.id}`}
              person={person}
              minutes={minutes}
              onCleared={() => {
                learn(person.id, 0);
                setCleared(true);
              }}
            />
          ) : (
            <Keypad
              key={`keypad-${person.id}`}
              person={person}
              onLocked={(seconds) => {
                setCleared(false);
                learn(person.id, lockEndsAt(seconds, Date.now()));
              }}
              onWrong={() => {
                setCleared(false);
                // the fifth wrong code locks the person: the names, read again, say so at once
                void people.refetch();
              }}
            />
          )}
          <Button type="button" variant="ghost" size="lg" className="w-full" onClick={back}>
            <ArrowLeft className="size-5" strokeWidth={2} aria-hidden="true" />
            {t("back_to_names")}
          </Button>
        </>
      )}
    </section>
  );
}

/** Step 1: a name per person who holds a pad code, by name; a locked person's button carries a lock and "locked". */
function People({
  people,
  loading,
  error,
  onRetry,
  lockedNow,
  onPick,
}: {
  people: PadPerson[] | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  lockedNow: (person: PadPerson) => boolean;
  onPick: (person: PadPerson) => void;
}) {
  const t = useTranslations("pad");
  if (error !== null) {
    return (
      <div className="space-y-3">
        <Alert>{error}</Alert>
        <Button type="button" variant="secondary" size="lg" className="w-full" onClick={onRetry}>
          {t("people_retry")}
        </Button>
      </div>
    );
  }
  if (loading || people === undefined) {
    return (
      <p role="status" className="text-center text-[15px] text-neutral-600">
        {t("people_loading")}
      </p>
    );
  }
  if (people.length === 0) {
    return <p className="rounded-xl bg-neutral-100 px-4 py-3 text-center text-[15px] text-neutral-700">{t("people_none")}</p>;
  }
  return (
    <ul aria-label={t("people_label")} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {people.map((person) => {
        const locked = lockedNow(person);
        return (
          <li key={person.id} className="min-w-0">
            <button
              type="button"
              aria-label={locked ? t("person_locked_aria", { name: person.name }) : person.name}
              className={`${personKey} ${locked ? "border-amber-300 bg-amber-50 text-neutral-900 hover:bg-amber-100" : "border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50 active:bg-neutral-100"}`}
              onClick={() => onPick(person)}
            >
              <span className="max-w-full truncate">{person.name}</span>
              {locked ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-amber-800">
                  <LockKeyhole className="size-4" strokeWidth={2} aria-hidden="true" />
                  {t("person_locked")}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Step 2, open: the keypad. The code goes with the person's id (ADR 0035), so only their own lock counts it. */
function Keypad({ person, onLocked, onWrong }: { person: PadPerson; onLocked: (seconds: number) => void; onWrong: () => void }) {
  const t = useTranslations("pad");
  const errorText = useErrorText();
  const unlock = useActing((s) => s.unlock);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const press = useCallback((digit: string) => setCode((current) => (current.length < MAX_DIGITS ? current + digit : current)), []);

  const submit = useCallback(async () => {
    if (busy || code.length < MIN_DIGITS) return;
    setBusy(true);
    setError(null);
    try {
      await unlock(code, person.id);
    } catch (failure) {
      const seconds = lockedSecondsOf(failure);
      if (seconds !== null) {
        onLocked(seconds);
      } else {
        setError(failure);
        onWrong();
      }
    } finally {
      // a code is never kept on screen after it was tried
      setCode("");
      setBusy(false);
    }
  }, [busy, code, unlock, person.id, onLocked, onWrong]);

  // a keyboard on the pad (or a test) types the same code
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setCode((current) => current.slice(0, -1));
      else if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.tagName !== "BUTTON") void submit();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [press, submit]);

  // a dot per digit typed, and empty ones up to the shortest code
  const slots = Math.max(MIN_DIGITS, code.length);

  return (
    <>
      <output aria-label={t("code_label")} aria-live="polite" className="flex min-h-10 items-center justify-center gap-3.5">
        <span className="sr-only">{t("code_entered", { count: code.length })}</span>
        {Array.from({ length: slots }, (_, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={`size-3.5 rounded-full motion-safe:transition-colors motion-safe:duration-150 ${index < code.length ? "bg-neutral-900" : "border-2 border-neutral-300"}`}
          />
        ))}
      </output>
      {error ? <Alert>{errorText.message(error)}</Alert> : null}
      <div className="grid grid-cols-3 gap-3">
        {DIGITS.map((digit) => (
          <button key={digit} type="button" className={digitKey} onClick={() => press(digit)} disabled={busy}>
            {digit}
          </button>
        ))}
        <button type="button" aria-label={t("clear_aria")} className={`${key} text-base`} onClick={() => setCode("")} disabled={busy}>
          {t("clear")}
        </button>
        <button type="button" className={digitKey} onClick={() => press("0")} disabled={busy}>
          0
        </button>
        <Button type="button" size="xl" compact className="h-18" onClick={() => void submit()} disabled={busy || code.length < MIN_DIGITS}>
          {busy ? t("checking") : t("unlock")}
        </Button>
      </div>
    </>
  );
}

/** Step 2, locked: how long the person's own lock still runs, and the way a manager lifts it now. */
function Locked({ person, minutes, onCleared }: { person: PadPerson; minutes: number; onCleared: () => void }) {
  const t = useTranslations("pad");
  const [asking, setAsking] = useState(false);
  return (
    <>
      <div role="alert" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-amber-900">
        <p className="flex items-center justify-center gap-2 text-base font-semibold">
          <LockKeyhole className="size-5 shrink-0" strokeWidth={2} aria-hidden="true" />
          {t("locked_for", { minutes })}
        </p>
        <p className="text-[15px]">{t("locked_why")}</p>
      </div>
      <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setAsking(true)}>
        {t("clear_lock")}
      </Button>
      {asking ? (
        <ClearLockDialog
          person={person}
          onClose={() => setAsking(false)}
          onCleared={() => {
            setAsking(false);
            onCleared();
          }}
        />
      ) : null}
    </>
  );
}

/** A manager's or the admin's PIN (their own pad code) lifts the person's lock (pad.clear_lock); a refusal comes in the page language. */
function ClearLockDialog({ person, onClose, onCleared }: { person: PadPerson; onClose: () => void; onCleared: () => void }) {
  const t = useTranslations("pad");
  const errorText = useErrorText();
  const clear = useClearPadLock();
  // one key per request (ADR 0030); the PIN is left out of the key's payload, as the API leaves it out of its fingerprint
  const keys = useIdempotencyKey();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<unknown>(null);
  const title = t("clear_title", { name: person.name });
  const valid = PIN.test(pin);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || clear.isPending) return;
    setError(null);
    try {
      await clear.mutateAsync({ body: { user_id: person.id, pin }, idempotencyKey: keys.keyFor({ user_id: person.id }) });
      keys.done();
      onCleared();
    } catch (failure) {
      setError(failure);
      setPin("");
      // a refused PIN wrote nothing: the next try is a new request with a new key; an unknown outcome keeps the key
      keys.failed(failure);
    }
  }

  return (
    <Modal label={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <h2 className="text-lg font-semibold text-neutral-900">{title}</h2>
        <p className="text-base text-neutral-700">{t("clear_intro", { name: person.name })}</p>
        {error ? <Alert>{errorText.message(error)}</Alert> : null}
        <Field label={t("clear_pin")} hint={t("clear_pin_hint")}>
          {(props) => (
            <TextInput
              {...props}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={6}
              controlSize="lg"
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" loading={clear.isPending} disabled={!valid}>
            {clear.isPending ? t("clearing") : t("clear_submit")}
          </Button>
          <Button type="button" variant="secondary" size="lg" onClick={onClose}>
            {t("clear_cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
