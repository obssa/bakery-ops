# ADR 0035: Per-waiter pad locks, cleared by a manager

- Status: **accepted** (phase-6/pad-locks, 2026-12-10)
- Date: 2026-12-10
- Phase: 6 (follow-up)

## Context

The shared waiter pad sent only the typed short code (`POST /short-code/verify`). A wrong code identifies nobody, so `ShortCodes::verify`
counted wrong codes against the entry point (branch + device fingerprint, `AttemptCounter`). After five wrong codes the whole tablet was
locked for 15 minutes (architecture.md section 3: "5 attempts then 15-min lockout"):

- every waiter on that tablet was locked out during service, because of one person's mistakes;
- nobody could lift the lock before the 15 minutes ran out.

On 2026-12-10 Ramin decided: **the lock is per waiter, not every waiter; and a manager can clear a lock.**

## Decision

1. **The lock screen names the person first** (architecture.md section 6 said "numeric keypad for the short code"):
   - step 1, "Who are you?": a big button per active person of the branch who holds a pad code (`GET /short-code/people`, read by the
     signed-in pad account: `{ data: [{ id, name, locked_seconds }] }` by name), a locked person marked with a lock and "locked";
   - step 2: the keypad, headed with the chosen name, which sends the code with `user_id`.
2. **A named try counts against that person only** (`users.short_code_attempts`, `pin_locked_until`, the row locked while the code is
   checked), never against the device. Five wrong codes lock that person for 15 minutes; everyone else still unlocks the same tablet. The
   anonymous path (no `user_id`, an older client) is kept as it was: it still locks the tablet after five.
3. **A manager or the admin clears a lock on the pad** (`POST /short-code/clear-lock`, `{ user_id?, pin }`, Idempotency-Key):
   - the PIN is their own pad code and must hold the new permission `pad.clear_lock` (admin, manager; grant-only migration
     `2026_12_10_100000_grant_pad_clear_lock_permission`), checked by `Access::verifyPinFor` with the lockout every PIN prompt has;
   - it lifts the named person's count and lock (404 for a person of another branch) and this tablet's anonymous lock;
   - one audited write: `user.short_code.lock_cleared` on the person (or the event `short_code.lock_cleared` on the device when no one is
     named), the pad account as actor, the PIN holder as acting user and as `cleared_by_user_id`.
4. Both routes are station routes (`device` middleware) behind `auth:sanctum` + `can:identity.authenticated`: any signed-in pad account
   may list the names and ask; the PIN decides the clear.

## Consequences

- The pad shows the names of the people who hold a pad code to anyone holding the tablet. They are first names on a shared tablet in the
  room, already shown on every order ("Acting: ..."); the codes stay hashed and are never shown.
- Guessing is bounded per person: five tries per person per 15 minutes (plus the route's throttle), instead of five per tablet. A person
  who is guessed at is locked, not the room, and a manager can lift it at once.
- The e2e helpers pick the person's name before typing (`typeCode(page, name, code)`), and the lockout flow now proves the new rule:
  one waiter locked, another person still unlocks, a waiter's PIN refused, a manager's PIN clears it.
