import { expect, test } from "@playwright/test";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import { lockEndsAt, lockedSecondsOf, lockMinutesLeft, SHORT_CODE_LOCKED_KEY } from "../../src/lib/acting";
import { ApiError } from "../../src/lib/api/client";
import type { ApiErrorBody } from "../../src/lib/api/types";

// ADR 0035, the logic under the pad's per-waiter lock (no browser, no stack): the 423 of a locked person gives the seconds the lock still
// runs, the lock screen turns them into an instant on the device clock and says the minutes left rounded up; every new string of the lock
// screen is in both languages, the Amharic with no Latin letter outside its placeholders.

const NEW_KEYS = [
  "who_title",
  "who_hint",
  "people_label",
  "people_loading",
  "people_none",
  "people_retry",
  "person_locked",
  "person_locked_aria",
  "enter_code_for",
  "back_to_names",
  "locked_for",
  "locked_why",
  "clear_lock",
  "clear_title",
  "clear_intro",
  "clear_pin",
  "clear_pin_hint",
  "clear_submit",
  "clearing",
  "clear_cancel",
  "cleared",
] as const;

test.describe("pad lock logic (ADR 0035)", () => {
  test("a 423 identity.short_code.locked gives its seconds; anything else gives null", () => {
    // the API sends the seconds beside its message (IdentityError::shortCodeLocked)
    const body: ApiErrorBody & { retry_after_seconds: number } = { message_key: SHORT_CODE_LOCKED_KEY, retry_after_seconds: 840 };
    const locked = new ApiError(423, body);
    expect(lockedSecondsOf(locked)).toBe(840);
    // a 423 without its seconds still locks, for a minute, rather than letting the pad say nothing
    expect(lockedSecondsOf(new ApiError(423, { message_key: SHORT_CODE_LOCKED_KEY }))).toBe(60);
    expect(lockedSecondsOf(new ApiError(401, { message_key: "identity.short_code.invalid" }))).toBeNull();
    expect(lockedSecondsOf(new ApiError(423, { message_key: "shifts.count.locked" }))).toBeNull();
    expect(lockedSecondsOf(new Error("offline"))).toBeNull();
  });

  test("a lock ends its seconds after it was read, and the minutes left round up", () => {
    const readAt = 1_000_000;
    expect(lockEndsAt(0, readAt)).toBe(0);
    const end = lockEndsAt(900, readAt);
    expect(end).toBe(readAt + 900_000);
    expect(lockMinutesLeft(end, readAt)).toBe(15);
    expect(lockMinutesLeft(end, readAt + 1_000)).toBe(15);
    expect(lockMinutesLeft(end, end - 10_000)).toBe(1);
    expect(lockMinutesLeft(end, end)).toBe(0);
    expect(lockMinutesLeft(0, readAt)).toBe(0);
  });

  test("every new string of the lock screen is in both languages, the Amharic in Ethiopic script", () => {
    for (const key of NEW_KEYS) {
      const english = (en.pad as Record<string, string>)[key];
      const amharic = (am.pad as Record<string, string>)[key];
      expect(english, `en pad.${key}`).toBeTruthy();
      expect(amharic, `am pad.${key}`).toBeTruthy();
      // the placeholders and the ICU plural's own words are code, not language
      const words = amharic.replace(/\{name\}|\{minutes, plural,|\bone \{|\bother \{|[{}#]/g, "");
      expect(words, `am pad.${key} holds a Latin letter`).not.toMatch(/[A-Za-z]/);
    }
  });
});
