<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http\Controllers;

use App\Modules\Audit\Contracts\AuditedAction;
use App\Modules\Identity\Contracts\Access;
use App\Modules\Identity\Contracts\ActingAsSession;
use App\Modules\Identity\Contracts\Authenticate;
use App\Modules\Identity\Contracts\ShortCodes;
use App\Modules\Identity\Exceptions\IdentityError;
use App\Modules\Identity\Http\Middleware\ResolveActor;
use App\Modules\Identity\Http\Requests\ClearShortCodeLockRequest;
use App\Modules\Identity\Http\Requests\VerifyShortCodeRequest;
use App\Modules\Identity\Http\Resources\UserResource;
use App\Modules\Identity\Models\User;
use App\Shared\Actor\ActorContext;
use App\Shared\Models\Branch;
use App\Shared\Tenancy\CurrentBranch;
use Illuminate\Http\JsonResponse;

/**
 * The shared pad's lock screen (ADR 0035: the waiter picks their name, then types their code).
 *
 * POST /short-code/verify (public, throttled): the pad must say which device it is (X-Device-Id); an enrolled device gives the
 * branch, otherwise branch_id is required until Phase 5. The right code starts a 10-minute acting session and returns the actor.
 * When the pad is also logged in (bearer token), the audit row names that account as actor and the verified person as acting user.
 * With user_id (the name the waiter picked) a wrong code counts against that person only (ShortCodes::verify).
 *
 * GET /short-code/people (the pad account, signed in): the names to pick from, { data: [{ id, name, locked_seconds }] } by name.
 *
 * POST /short-code/clear-lock (the pad account, signed in, Idempotency-Key): { user_id?, pin }. The PIN must be the short code of an
 * active person of the branch holding pad.clear_lock (a manager, the admin; Access::verifyPinFor, which locks the prompt after wrong
 * PINs like any other). Lifts the named person's lock (404 for a person of another branch) and this device's anonymous lock; the audit
 * row names the pad account as actor and the PIN holder as acting user (and cleared_by_user_id). Answers { data: the person | null }.
 */
final class ShortCodeController
{
    public function __construct(
        private readonly ShortCodes $shortCodes,
        private readonly ActingAsSession $sessions,
        private readonly Authenticate $auth,
        private readonly AuditedAction $audit,
        private readonly ActorContext $actor,
        private readonly CurrentBranch $branch,
        private readonly Access $access,
    ) {}

    public function verify(VerifyShortCodeRequest $request): JsonResponse
    {
        $fingerprint = trim((string) $request->header(ResolveActor::DEVICE_HEADER, ''));
        if ($fingerprint === '') {
            throw IdentityError::deviceRequired();
        }
        $device = ResolveActor::deviceFor($request, null);
        $branchId = $device !== null ? $device->branch_id : ($request->branchId() ?? throw IdentityError::branchRequired());

        $user = $this->shortCodes->verify($branchId, $request->code(), $fingerprint, $request->userId());

        $this->branch->set(Branch::query()->findOrFail($branchId));
        $account = $request->user('sanctum');
        if ($account instanceof User && $account->branch_id === $branchId && $account->is_active) {
            $this->actor->authenticate($account->id)->actingAs($user->id);
        } else {
            $this->actor->authenticate($user->id);
        }
        $this->actor->onDevice($device?->id);

        $session = $this->sessions->start($user, $device);
        $this->audit->recordEvent('short_code.verified', $user->getMorphClass(), $user->id, [
            'acting_session_id' => $session->id,
            'device_id' => $device?->id,
        ]);

        return response()->json([
            'user' => UserResource::brief($user),
            'permissions' => $this->auth->permissionsOf($user),
            'acting_session' => [
                'id' => $session->id,
                'started_at' => $session->started_at->toIso8601String(),
                'expires_at' => $session->expires_at->toIso8601String(),
            ],
        ]);
    }

    public function people(): JsonResponse
    {
        return response()->json(['data' => $this->shortCodes->people($this->branch->id())]);
    }

    public function clearLock(ClearShortCodeLockRequest $request): JsonResponse
    {
        $branchId = $this->branch->id();
        $userId = $request->userId();
        // the person first, so a stranger's id is a 404 that costs no PIN try
        $user = $userId === null ? null : User::query()->findOrFail($userId);
        $approver = $this->access->verifyPinFor('pad.clear_lock', $request->pin());

        $this->actor->actingAs($approver->id);
        $fingerprint = trim((string) $request->header(ResolveActor::DEVICE_HEADER, ''));
        $this->shortCodes->clearLock($branchId, $fingerprint, $user, $approver, $this->actor->deviceId());

        return response()->json(['data' => $user === null ? null : ShortCodes::person($user->refresh())]);
    }
}
