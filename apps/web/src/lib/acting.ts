"use client";

import { create } from "zustand";
import { ApiError, request } from "./api/client";
import { uuid } from "./api/idempotency";
import type { Locale, ShortCodeVerified } from "./api/types";
import { actingHooks, useSession } from "./session";
import { ACTING_SESSION_HEADER } from "./outbox/logic";

// The shared pad (docs/architecture.md section 6): the device is signed in as the pad account, and a waiter wakes it
// by picking their name and typing their short code (ADR 0035: the name goes with the code as user_id, so five wrong codes lock that
// waiter only, never the tablet). POST /short-code/verify starts a 10-minute acting session; every pad call then carries its id
// in X-Acting-Session so the API stamps the waiter, not the pad account (and, like every call of the shell since step 5.1b, the
// device's id in X-Device-Id: lib/device.ts). The session lives in memory only: a reload, a lock or the end of the session
// leaves the pad locked, never open.

/** Locks the pad after this long without a touch. */
export const IDLE_LOCK_MS = 60_000;

export const ACTING_HEADER = ACTING_SESSION_HEADER;

export type LockReason = "idle" | "expired" | "manual";

export interface ActingUser {
  id: number;
  name: string;
  locale: Locale;
}

interface ActingState {
  user: ActingUser | null;
  sessionId: number | null;
  /** device clock instant the session ends (the server's length added to now, so a skewed clock does not matter) */
  expiresAt: number | null;
  /** the last touch on the pad, device clock */
  touchedAt: number;
  /** why the pad is locked right now (null when open or never opened) */
  lockedBy: LockReason | null;
  /** `userId`: the person picked on the lock screen, whose own lock counts a wrong code */
  unlock: (code: string, userId: number) => Promise<void>;
  lock: (reason: LockReason) => void;
  touch: () => void;
}

export const useActing = create<ActingState>()((set, get) => ({
  user: null,
  sessionId: null,
  expiresAt: null,
  touchedAt: 0,
  lockedBy: null,

  async unlock(code, userId) {
    const { token, me } = useSession.getState();
    if (!token || !me) throw new Error("the pad account is not signed in");
    const verified = await request<ShortCodeVerified>("/short-code/verify", {
      method: "POST",
      body: { code, user_id: userId, branch_id: me.user.branch_id },
      token,
      idempotencyKey: uuid(),
    });
    const length = Date.parse(verified.acting_session.expires_at) - Date.parse(verified.acting_session.started_at);
    const now = Date.now();
    set({
      user: { id: verified.user.id, name: verified.user.name, locale: verified.user.locale },
      sessionId: verified.acting_session.id,
      expiresAt: now + (Number.isFinite(length) && length > 0 ? length : 10 * 60_000),
      touchedAt: now,
      lockedBy: null,
    });
  },

  lock(reason) {
    if (get().user === null) return;
    set({ user: null, sessionId: null, expiresAt: null, lockedBy: reason });
  },

  touch() {
    if (get().user !== null) set({ touchedAt: Date.now() });
  },
}));

/**
 * Whether a 401 identity.acting_session.expired locks the pad now: a call made now (no session named) does; a queued write does only when
 * it carried the session of the waiter who has the pad now. Waiter A's write refused after A's session ended never locks waiter B out
 * (ADR 0029).
 */
export function expiryLocks(current: number | null, refused: number | null | undefined): boolean {
  return refused === undefined || refused === current;
}

// a 401 identity.acting_session.expired from any call locks the pad (the device stays signed in)
actingHooks.onExpired = (sessionId) => {
  const state = useActing.getState();
  if (expiryLocks(state.sessionId, sessionId)) state.lock("expired");
};

/** Why the pad should lock now, or null: 60 s without a touch, or the 10-minute session over. */
export function lockDue(state: Pick<ActingState, "user" | "expiresAt" | "touchedAt">, now: number): LockReason | null {
  if (state.user === null) return null;
  if (state.expiresAt !== null && now >= state.expiresAt) return "expired";
  if (now - state.touchedAt >= IDLE_LOCK_MS) return "idle";
  return null;
}

/** The 423 of a locked short code (ADR 0035: the person picked on the lock screen has their own lock). */
export const SHORT_CODE_LOCKED_KEY = "identity.short_code.locked";

/** The seconds a 423 identity.short_code.locked says the lock still runs, or null for any other failure. */
export function lockedSecondsOf(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.status !== 423 || error.key !== SHORT_CODE_LOCKED_KEY) return null;
  const seconds = error.body.retry_after_seconds;
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
}

/** The device-clock instant a lock ends: `seconds` as the API gave them at `readAt` (device clock); 0 when not locked. */
export function lockEndsAt(seconds: number, readAt: number): number {
  return seconds > 0 ? readAt + seconds * 1000 : 0;
}

/** Whole minutes left of a lock that ends at `endsAt`, rounded up (10 s left is "1 minute"); 0 once it has run out. */
export function lockMinutesLeft(endsAt: number, now: number): number {
  return endsAt > now ? Math.ceil((endsAt - now) / 60_000) : 0;
}

/** The headers of a pad call: the acting session when a waiter has the pad (the client adds the device, lib/device.ts). */
export function actingHeaders(): Record<string, string> {
  const sessionId = useActing.getState().sessionId;
  return sessionId === null ? {} : { [ACTING_HEADER]: String(sessionId) };
}

// signing the pad account out leaves the pad locked for whoever signs in next
useSession.subscribe((state, previous) => {
  if (previous.status === "signed-in" && state.status !== "signed-in") {
    useActing.setState({ user: null, sessionId: null, expiresAt: null, lockedBy: null });
  }
});
