<?php

declare(strict_types=1);

namespace App\Modules\Identity\Contracts;

use App\Modules\Audit\Contracts\AuditedAction;
use App\Modules\Identity\Exceptions\IdentityError;
use App\Modules\Identity\Models\User;
use App\Modules\Identity\Support\AttemptCounter;
use App\Shared\Tenancy\BranchScope;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Cache\Repository as Cache;
use Illuminate\Contracts\Hashing\Hasher;
use Illuminate\Hashing\HashManager;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * manifest identity.provides: "verifyShortCode(branch, code) -> User; argon2id; 5 attempts then 15-min lockout".
 * A short code is 4-6 digits, unique per branch, stored as an argon2id hash and never shown after creation; set and
 * reset are audited user writes with the hash redacted (Audit Snapshot). Verification never says which part was
 * wrong. Where failed attempts count depends on whether the pad named the person (the owner's decision of 2026-12-10, ADR 0035):
 *   - named (the pad's "Who are you?" step sends user_id): only against that user (short_code_attempts, pin_locked_until),
 *     never against the device, so one waiter's lock never stops another waiter on the same pad;
 *   - anonymous (an older client sends the code alone): against the entry point (branch + device fingerprint, AttemptCounter),
 *     which locks the whole tablet, as before.
 * Either lock lasts lock_minutes. clearLock() lifts a person's lock and the device's lock early, once a manager's PIN allowed it
 * (pad.clear_lock); people() is the pad's list of names with each person's lock.
 */
final class ShortCodes
{
    private readonly AttemptCounter $attempts;

    private readonly int $minDigits;

    private readonly int $maxDigits;

    private readonly int $maxAttempts;

    private readonly int $lockMinutes;

    public function __construct(
        private readonly AuditedAction $audit,
        private readonly HashManager $hashManager,
        Cache $cache,
    ) {
        $settings = config('bakery.identity.short_code');
        $settings = is_array($settings) ? $settings : [];
        $this->minDigits = self::intSetting($settings, 'min_digits', 4);
        $this->maxDigits = self::intSetting($settings, 'max_digits', 6);
        $this->maxAttempts = self::intSetting($settings, 'max_attempts', 5);
        $this->lockMinutes = self::intSetting($settings, 'lock_minutes', 15);
        $this->attempts = new AttemptCounter($cache, $this->maxAttempts, $this->lockMinutes);
    }

    /** Store $code for $user (admin typed it or the user chose it): format, uniqueness in the branch, audit. */
    public function set(User $user, string $code): void
    {
        $this->assertFormat($code);
        $this->assertAvailable($user->branch_id, $code, $user->id);

        $this->audit->run(function (User $u) use ($code): User {
            $u->forceFill(['short_code_hash' => $this->hasher()->make($code), 'short_code_attempts' => 0, 'pin_locked_until' => null])->save();

            return $u;
        }, $user, 'user.short_code.set');
    }

    /** Replace the user's code with a fresh random one and return it, the only time it is ever visible. */
    public function reset(User $user): string
    {
        $code = $this->generate($user->branch_id, $user->id);

        $this->audit->run(function (User $u) use ($code): User {
            $u->forceFill(['short_code_hash' => $this->hasher()->make($code), 'short_code_attempts' => 0, 'pin_locked_until' => null])->save();

            return $u;
        }, $user, 'user.short_code.reset');

        return $code;
    }

    /** Throws identity.short_code.taken when another user of the branch already holds $code. */
    public function assertAvailable(int $branchId, string $code, ?int $exceptUserId = null): void
    {
        foreach ($this->candidates($branchId) as $other) {
            if ($other->id !== $exceptUserId && $this->matches($other, $code)) {
                throw IdentityError::shortCodeTaken();
            }
        }
    }

    public function assertFormat(string $code): void
    {
        if (preg_match('/^\d{'.$this->minDigits.','.$this->maxDigits.'}$/', $code) !== 1) {
            throw IdentityError::shortCodeFormat();
        }
    }

    /**
     * The user of $branchId whose code is $code. $entryPoint names where the code was typed (a device fingerprint,
     * an IP) for the anonymous lockout; $userId, when the pad named the person, checks the code against that person alone
     * and counts a wrong one against that person alone (the entry point is neither checked nor counted).
     *
     * @throws IdentityError identity.short_code.invalid (401) or identity.short_code.locked (423)
     */
    public function verify(int $branchId, string $code, string $entryPoint, ?int $userId = null): User
    {
        if ($userId !== null) {
            return $this->verifyNamed($branchId, $code, $userId);
        }

        $key = $this->entryPointKey($branchId, $entryPoint);
        if (($remaining = $this->attempts->reserve($key)) > 0) {
            throw IdentityError::shortCodeLocked($remaining);
        }

        if (preg_match('/^\d{'.$this->minDigits.','.$this->maxDigits.'}$/', $code) === 1) {
            foreach ($this->candidates($branchId) as $candidate) {
                if (! $this->matches($candidate, $code)) {
                    continue;
                }
                if ($candidate->isPinLocked()) {
                    $this->attempts->release($key);

                    throw IdentityError::shortCodeLocked($candidate->pinLockRemainingSeconds());
                }
                $this->attempts->clear($key);
                $this->resetUserAttempts($candidate);

                return $candidate;
            }
        }

        $this->attempts->failed($key);

        throw IdentityError::shortCodeInvalid();
    }

    /**
     * The pad's "Who are you?" list: the people of $branchId who can unlock it (candidates()), by name, each with the seconds their
     * own lock still runs (0 when not locked).
     *
     * @return list<array{id: int, name: string, locked_seconds: int}>
     */
    public function people(int $branchId): array
    {
        $people = $this->candidates($branchId)->all();
        usort($people, fn (User $a, User $b): int => strcasecmp($a->name, $b->name) ?: $a->id <=> $b->id);

        return array_map(fn (User $user): array => self::person($user), $people);
    }

    /**
     * @return array{id: int, name: string, locked_seconds: int}
     */
    public static function person(User $user): array
    {
        return ['id' => $user->id, 'name' => $user->name, 'locked_seconds' => $user->pinLockRemainingSeconds()];
    }

    /**
     * Lift a lock before it runs out, once $clearedBy's PIN allowed it (the caller checked pad.clear_lock with Access::verifyPinFor):
     * $user's own count and lock (when the pad named someone) and the anonymous lock of the device $entryPoint (its fingerprint; an
     * empty one has none). One audited write: on $user when named, else an event on the device; either names who cleared it.
     */
    public function clearLock(int $branchId, string $entryPoint, ?User $user, User $clearedBy, ?int $deviceId): void
    {
        $key = $entryPoint === '' ? null : $this->entryPointKey($branchId, $entryPoint);
        $deviceLocked = $key !== null && $this->attempts->lockedFor($key) > 0;
        $context = ['cleared_by_user_id' => $clearedBy->id, 'device_lock_cleared' => $deviceLocked];

        if ($user !== null) {
            $this->audit->run(function (User $u): User {
                $u->forceFill(['short_code_attempts' => 0, 'pin_locked_until' => null])->save();

                return $u;
            }, $user, 'user.short_code.lock_cleared', $context);
        } else {
            $this->audit->recordEvent('short_code.lock_cleared', 'device', $deviceId, $context);
        }

        if ($key !== null) {
            $this->attempts->clear($key);
        }
    }

    /**
     * The users of $branchId that can be matched at all: active, not deleted, holding a code.
     *
     * @return Collection<int, User>
     */
    public function candidates(int $branchId): Collection
    {
        return User::query()
            ->withoutGlobalScope(BranchScope::class)
            ->where('branch_id', $branchId)
            ->where('is_active', true)
            ->whereNotNull('short_code_hash')
            ->orderBy('id')
            ->get();
    }

    public function matches(User $user, string $code): bool
    {
        return $user->short_code_hash !== null && $this->hasher()->check($code, $user->short_code_hash);
    }

    /**
     * The named user's row is locked (FOR UPDATE) while the code is checked and the count written, so parallel wrong tries
     * against one person are taken one at a time and never check more than max_attempts codes before the lock. A lock that
     * has run out is a fresh start: the count begins again at 0 (it used to carry on from max_attempts, so one wrong try
     * after the 15 minutes locked the person again). Nothing here touches the entry point's count: a named try is that person's alone.
     */
    private function verifyNamed(int $branchId, string $code, int $userId): User
    {
        // the outcome leaves the transaction as a value: throwing inside it would roll back the count it just wrote
        /** @var array{0: 'ok'|'locked'|'invalid', 1: User|null, 2: int} $result */
        $result = DB::transaction(function () use ($branchId, $code, $userId): array {
            $user = User::query()
                ->withoutGlobalScope(BranchScope::class)
                ->where('branch_id', $branchId)
                ->whereKey($userId)
                ->lockForUpdate()
                ->first();

            if ($user === null || ! $user->is_active || ! $user->hasShortCode()) {
                return ['invalid', null, 0];
            }
            if ($user->isPinLocked()) {
                return ['locked', $user, $user->pinLockRemainingSeconds()];
            }
            if ($this->matches($user, $code)) {
                $this->resetUserAttempts($user);

                return ['ok', $user, 0];
            }

            $failures = ($user->pin_locked_until === null ? $user->short_code_attempts : 0) + 1;
            $user->forceFill([
                'short_code_attempts' => $failures,
                'pin_locked_until' => $failures >= $this->maxAttempts ? CarbonImmutable::now()->addMinutes($this->lockMinutes) : null,
            ])->saveQuietly();

            return ['invalid', $user, 0];
        });
        [$outcome, $user, $lockedFor] = $result;

        if ($outcome === 'ok' && $user !== null) {
            return $user;
        }
        if ($outcome === 'locked') {
            throw IdentityError::shortCodeLocked($lockedFor);
        }

        throw IdentityError::shortCodeInvalid();
    }

    /** The AttemptCounter key of an anonymous entry point (branch + device fingerprint). */
    private function entryPointKey(int $branchId, string $entryPoint): string
    {
        return "short-code:{$branchId}:{$entryPoint}";
    }

    private function resetUserAttempts(User $user): void
    {
        if ($user->short_code_attempts === 0 && $user->pin_locked_until === null) {
            return;
        }
        $user->forceFill(['short_code_attempts' => 0, 'pin_locked_until' => null])->saveQuietly();
    }

    /** A random code of min_digits that nobody in the branch holds, the user's own current code included (the space is small, so collisions are retried). */
    private function generate(int $branchId, int $forUserId): string
    {
        $others = $this->candidates($branchId);
        $max = (10 ** $this->minDigits) - 1;
        for ($try = 0; $try < 200; $try++) {
            $code = str_pad((string) random_int(0, $max), $this->minDigits, '0', STR_PAD_LEFT);
            $taken = $others->contains(fn (User $u): bool => $this->matches($u, $code));
            if (! $taken) {
                return $code;
            }
        }

        throw IdentityError::shortCodeTaken();
    }

    /** argon2id, as architecture.md section 10 requires for short codes; parameters from config/hashing.php (argon). */
    private function hasher(): Hasher
    {
        return $this->hashManager->driver('argon2id');
    }

    /**
     * @param  array<string, mixed>  $settings
     */
    private static function intSetting(array $settings, string $key, int $default): int
    {
        $value = $settings[$key] ?? null;

        return is_int($value) && $value > 0 ? $value : $default;
    }
}
