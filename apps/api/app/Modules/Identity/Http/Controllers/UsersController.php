<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http\Controllers;

use App\Modules\Audit\Contracts\AuditedAction;
use App\Modules\Identity\Contracts\ShortCodes;
use App\Modules\Identity\Contracts\Stations;
use App\Modules\Identity\Exceptions\IdentityError;
use App\Modules\Identity\Http\Requests\ReplaceUserStationsRequest;
use App\Modules\Identity\Http\Requests\StoreUserRequest;
use App\Modules\Identity\Http\Requests\UpdateUserRequest;
use App\Modules\Identity\Http\Resources\UserResource;
use App\Modules\Identity\Models\User;
use App\Modules\Identity\Models\UserStationAssignment;
use App\Shared\Tenancy\CurrentBranch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Collection;
use Laravel\Sanctum\Contracts\HasAbilities;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * People (permission people.manage): users of the admin's branch. Every write is one AuditedAction; a user of
 * another branch is 404 because every lookup goes through the BranchScoped query (rule 8).
 */
final class UsersController
{
    public function __construct(
        private readonly AuditedAction $audit,
        private readonly ShortCodes $shortCodes,
        private readonly Stations $stations,
        private readonly CurrentBranch $branch,
    ) {}

    public function index(): AnonymousResourceCollection
    {
        return UserResource::collection(
            User::query()->with(['roles', 'permissions', 'stationAssignments.station'])->orderBy('name')->orderBy('id')->get(),
        );
    }

    public function store(StoreUserRequest $request): JsonResponse
    {
        $code = $request->shortCode();
        if ($code !== null) {
            $this->shortCodes->assertFormat($code);
            $this->shortCodes->assertAvailable($this->branch->id(), $code);
        }

        $user = $this->audit->run(function () use ($request): User {
            $user = new User;
            $user->fill($request->userAttributes());
            $user->branch_id = $this->branch->id();
            $user->save();
            $user->syncRoles([$request->role()]);
            $user->syncPermissions($request->permissions());

            return $user;
        }, null, 'user.create', ['role' => $request->role(), 'permissions' => $request->permissions()]);

        if ($code !== null) {
            $this->shortCodes->set($user, $code);
        }

        return response()->json((new UserResource($user->fresh() ?? $user))->resolve($request), 201);
    }

    public function update(UpdateUserRequest $request, int $id): JsonResponse
    {
        $user = User::query()->findOrFail($id);
        $context = array_filter(['role' => $request->role(), 'permissions' => $request->permissions()], fn ($v) => $v !== null);

        $this->audit->run(function (User $u) use ($request): User {
            $this->keepAnAdmin($request, $u);
            $u->fill($request->changes());
            $u->save();
            $role = $request->role();
            if ($role !== null) {
                $u->syncRoles([$role]);
            }
            $permissions = $request->permissions();
            if ($permissions !== null) {
                $u->syncPermissions($permissions);
            }
            $this->endSessions($request, $u);

            return $u;
        }, $user, 'user.update', $context);

        return response()->json((new UserResource($user->fresh() ?? $user))->resolve($request));
    }

    /**
     * A branch always keeps an active admin, and an admin never locks themselves out: taking away the admin role or switching off an active
     * admin is refused for oneself (409 identity.user.self_lockout; another admin may do it) and for the branch's last active admin (409
     * identity.user.last_admin). Runs inside the audited write's transaction with the branch's admins locked, so two admins demoting each
     * other at once cannot both pass.
     */
    private function keepAnAdmin(UpdateUserRequest $request, User $user): void
    {
        $demoted = $request->role() !== null && $request->role() !== 'admin';
        $switchedOff = ($request->changes()['is_active'] ?? null) === false;
        if (! ($demoted || $switchedOff) || ! $user->is_active || ! $user->hasRole('admin')) {
            return;
        }
        if ($request->user()?->getAuthIdentifier() === $user->id) {
            throw IdentityError::selfLockout();
        }
        $others = User::query()
            ->role('admin')
            ->where('branch_id', $user->branch_id)
            ->where('is_active', true)
            ->whereKeyNot($user->id)
            ->lockForUpdate()
            ->count();
        if ($others === 0) {
            throw IdentityError::lastAdmin();
        }
    }

    /**
     * Switching a person off or giving them a new password ends the sessions they already have: their bearer tokens are deleted, so
     * every tablet signed in as them gets a 401 on its next call and goes back to the sign-in page (lib/session.ts). Someone changing
     * their own password keeps the token of this very request and loses the others.
     */
    private function endSessions(UpdateUserRequest $request, User $user): void
    {
        $changes = $request->changes();
        if (($changes['is_active'] ?? null) !== false && ! array_key_exists('password', $changes)) {
            return;
        }
        $tokens = $user->tokens();
        $caller = $request->user();
        if ($caller instanceof User && $caller->id === $user->id) {
            /** @var HasAbilities|null $current a TransientToken under Sanctum::actingAs */
            $current = $caller->currentAccessToken();
            if ($current instanceof PersonalAccessToken) {
                $tokens->whereKeyNot($current->getKey());
            }
        }
        $tokens->delete();
    }

    public function resetShortCode(int $id): JsonResponse
    {
        $user = User::query()->findOrFail($id);
        $code = $this->shortCodes->reset($user);

        return response()->json(['user_id' => $user->id, 'short_code' => $code]);
    }

    public function replaceStations(ReplaceUserStationsRequest $request, int $id): JsonResponse
    {
        $user = User::query()->findOrFail($id);
        $assignments = $request->assignments();

        /** @var Collection<int, UserStationAssignment> $rows */
        $rows = $this->audit->run(
            fn (User $u) => $this->stations->replace($u, $assignments),
            $user,
            'user.stations.replace',
            ['assignments' => $assignments],
        );

        return response()->json([
            'user_id' => $user->id,
            'assignments' => $rows->map(fn (UserStationAssignment $a): array => [
                'station_id' => $a->station_id,
                'can_count' => $a->can_count,
                'is_overseer' => $a->is_overseer,
            ])->values()->all(),
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return response()->json((new UserResource(User::query()->findOrFail($id)))->resolve($request));
    }
}
