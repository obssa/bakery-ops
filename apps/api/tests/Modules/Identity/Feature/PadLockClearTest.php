<?php

declare(strict_types=1);

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Contracts\PermissionRegistry;
use App\Modules\Identity\Contracts\ShortCodes;
use App\Modules\Identity\Models\Device;
use App\Shared\Actor\ActorContext;
use App\Shared\Models\Branch;
use App\Shared\Tenancy\CurrentBranch;
use Illuminate\Database\Migrations\Migration;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/*
 * Per-waiter pad locks (the owner's decision of 2026-12-10, ADR 0035). The pad's lock screen asks "Who are you?" first
 * (GET /short-code/people) and then sends the code with the person's user_id: a wrong code counts against that person alone, so five
 * wrong codes lock that waiter and nobody else on the tablet. A manager or the admin lifts a lock early with their PIN
 * (POST /short-code/clear-lock, pad.clear_lock), which also lifts the tablet's own lock (the anonymous path older clients still use).
 */

beforeEach(function () {
    seedRoles();
    $this->branch = Branch::factory()->create();
    $this->device = Device::factory()->create(['branch_id' => $this->branch->id, 'fingerprint' => 'pad-1']);
    $this->almaz = makeUser($this->branch, 'waiter', ['name' => 'Almaz']);
    $this->bekele = makeUser($this->branch, 'waiter', ['name' => 'Bekele']);
    $this->manager = makeUser($this->branch, 'manager', ['name' => 'Selam']);
    // the account the shared pad is signed in as (it holds no code of its own, so it is not on the list)
    $this->pad = makeUser($this->branch, 'waiter', ['name' => 'Front pad']);
    actInBranch($this->branch);
    withActor(makeUser($this->branch, 'admin', ['name' => 'Abebe'])->id);
    $codes = app(ShortCodes::class);
    $codes->set($this->almaz, '4821');
    $codes->set($this->bekele, '7310');
    $codes->set($this->manager, '5566');
    app(CurrentBranch::class)->clear();
    app(ActorContext::class)->reset();

    /** A try on pad-1 naming $who (null: the anonymous path of an older client). */
    $this->unlock = fn (string $code, ?int $who) => $this->withHeaders(['X-Device-Id' => 'pad-1'])
        ->postJson('/api/v1/short-code/verify', ['code' => $code] + ($who === null ? [] : ['user_id' => $who]));
    /** The clear, sent by the signed-in pad from pad-1. */
    $this->clear = fn (array $body) => $this->withHeaders(['X-Device-Id' => 'pad-1'] + idempotencyKey())
        ->postJson('/api/v1/short-code/clear-lock', $body);
    /** Five wrong codes naming Almaz. */
    $this->lockAlmaz = function (): void {
        foreach (range(1, 5) as $i) {
            ($this->unlock)('0000', $this->almaz->id)->assertStatus(401)->assertJsonPath('message_key', 'identity.short_code.invalid');
        }
    };
});

it('locks only the waiter whose code was wrong five times; another waiter still unlocks on the same pad', function () {
    ($this->lockAlmaz)();

    // Almaz is locked, even with her right code, and the pad says for how long
    $locked = ($this->unlock)('4821', $this->almaz->id);
    $locked->assertStatus(423)->assertJsonPath('message_key', 'identity.short_code.locked');
    expect($locked->json('retry_after_seconds'))->toBeInt()->toBeGreaterThan(14 * 60)->toBeLessThanOrEqual(15 * 60);

    // Bekele, on the same tablet, right after: not locked by Almaz's tries
    ($this->unlock)('7310', $this->bekele->id)->assertOk()->assertJsonPath('user.id', $this->bekele->id);
    // and the tablet itself counted nothing: its anonymous path still opens for Bekele
    ($this->unlock)('7310', null)->assertOk()->assertJsonPath('user.id', $this->bekele->id);

    $this->almaz->refresh();
    $this->bekele->refresh();
    expect($this->almaz->short_code_attempts)->toBe(5)
        ->and($this->almaz->isPinLocked())->toBeTrue()
        ->and($this->bekele->short_code_attempts)->toBe(0)
        ->and($this->bekele->isPinLocked())->toBeFalse();
})->group('module:identity', 'feature');

it('still locks the whole tablet after five wrong codes on the anonymous path, and a named waiter still unlocks it', function () {
    foreach (range(1, 5) as $i) {
        ($this->unlock)('0000', null)->assertStatus(401);
    }
    ($this->unlock)('7310', null)->assertStatus(423)->assertJsonPath('message_key', 'identity.short_code.locked');

    // the named path never looks at the tablet's count
    ($this->unlock)('7310', $this->bekele->id)->assertOk()->assertJsonPath('user.id', $this->bekele->id);
})->group('module:identity', 'feature');

it('lists the people of the branch who hold a code, by name, with each one\'s lock', function () {
    ($this->lockAlmaz)();
    // neither a switched-off person nor a person of another branch is offered, codes or not
    $inactive = makeUser($this->branch, 'waiter', ['name' => 'Dawit', 'is_active' => false]);
    $other = Branch::factory()->create();
    $stranger = makeUser($other, 'waiter', ['name' => 'Chaltu']);
    actInBranch($other);
    withActor($stranger->id);
    app(ShortCodes::class)->set($stranger, '2468');
    actInBranch($this->branch);
    withActor($this->manager->id);
    app(ShortCodes::class)->set($inactive, '1357');
    app(CurrentBranch::class)->clear();
    app(ActorContext::class)->reset();
    loginAs($this->pad);

    $response = $this->withHeaders(['X-Device-Id' => 'pad-1'])->getJson('/api/v1/short-code/people');

    $response->assertOk();
    expect(array_column($response->json('data'), 'name'))->toBe(['Almaz', 'Bekele', 'Selam'])
        ->and(array_column($response->json('data'), 'id'))->toBe([$this->almaz->id, $this->bekele->id, $this->manager->id])
        ->and($response->json('data.0.locked_seconds'))->toBeInt()->toBeGreaterThan(14 * 60)->toBeLessThanOrEqual(15 * 60)
        ->and($response->json('data.1.locked_seconds'))->toBe(0)
        ->and($response->json('data.2.locked_seconds'))->toBe(0)
        ->and(array_keys($response->json('data.0')))->toEqualCanonicalizing(['id', 'name', 'locked_seconds']);
})->group('module:identity', 'feature');

it('needs a signed-in pad account to list the people', function () {
    $this->withHeaders(['X-Device-Id' => 'pad-1'])->getJson('/api/v1/short-code/people')->assertStatus(401);
})->group('module:identity', 'feature');

it('lifts a waiter\'s lock with a manager\'s PIN, audited as the pad account acting for the manager', function () {
    ($this->lockAlmaz)();
    loginAs($this->pad);

    $response = ($this->clear)(['user_id' => $this->almaz->id, 'pin' => '5566']);

    $response->assertOk()
        ->assertJsonPath('data.id', $this->almaz->id)
        ->assertJsonPath('data.name', 'Almaz')
        ->assertJsonPath('data.locked_seconds', 0);
    $this->almaz->refresh();
    expect($this->almaz->short_code_attempts)->toBe(0)->and($this->almaz->pin_locked_until)->toBeNull();

    $row = AuditLog::query()->withoutGlobalScopes()->where('action', 'user.short_code.lock_cleared')->sole();
    expect($row->subject_id)->toBe($this->almaz->id)
        ->and($row->actor_id)->toBe($this->pad->id)
        ->and($row->acting_user_id)->toBe($this->manager->id)
        ->and($row->device_id)->toBe($this->device->id)
        ->and($row->context['cleared_by_user_id'] ?? null)->toBe($this->manager->id);

    // Almaz opens the pad with her code at once, without waiting out the 15 minutes
    ($this->unlock)('4821', $this->almaz->id)->assertOk()->assertJsonPath('user.id', $this->almaz->id);
})->group('module:identity', 'feature');

it('lifts the tablet\'s own lock with a manager\'s PIN, with or without a person named', function () {
    foreach (range(1, 5) as $i) {
        ($this->unlock)('0000', null)->assertStatus(401);
    }
    ($this->unlock)('4821', null)->assertStatus(423);
    loginAs($this->pad);

    ($this->clear)(['pin' => '5566'])->assertOk()->assertJsonPath('data', null);

    $row = AuditLog::query()->withoutGlobalScopes()->where('action', 'short_code.lock_cleared')->sole();
    expect($row->subject_type)->toBe('device')
        ->and($row->subject_id)->toBe($this->device->id)
        ->and($row->acting_user_id)->toBe($this->manager->id)
        ->and($row->after['cleared_by_user_id'] ?? null)->toBe($this->manager->id)
        ->and($row->after['device_lock_cleared'] ?? null)->toBeTrue();
    ($this->unlock)('4821', null)->assertOk()->assertJsonPath('user.id', $this->almaz->id);

    // naming a person lifts the tablet's lock too
    foreach (range(1, 5) as $i) {
        ($this->unlock)('0000', null)->assertStatus(401);
    }
    ($this->clear)(['user_id' => $this->bekele->id, 'pin' => '5566'])->assertOk()->assertJsonPath('data.id', $this->bekele->id);
    expect(AuditLog::query()->withoutGlobalScopes()->where('action', 'user.short_code.lock_cleared')->sole()->context['device_lock_cleared'] ?? null)->toBeTrue();
    ($this->unlock)('7310', null)->assertOk()->assertJsonPath('user.id', $this->bekele->id);
})->group('module:identity', 'feature');

it('refuses a waiter\'s PIN, and the lock stays', function () {
    ($this->lockAlmaz)();
    loginAs($this->pad);

    ($this->clear)(['user_id' => $this->almaz->id, 'pin' => '7310'])
        ->assertStatus(403)
        ->assertJsonPath('message_key', 'identity.pin.rejected')
        ->assertJsonStructure(['message_key', 'message_en', 'message_am']);

    expect($this->almaz->fresh()?->isPinLocked())->toBeTrue()
        ->and(AuditLog::query()->withoutGlobalScopes()->whereIn('action', ['user.short_code.lock_cleared', 'short_code.lock_cleared'])->exists())->toBeFalse();
    ($this->unlock)('4821', $this->almaz->id)->assertStatus(423);
})->group('module:identity', 'feature');

it('refuses a clear without an Idempotency-Key, without a PIN, and for a person of another branch', function () {
    ($this->lockAlmaz)();
    loginAs($this->pad);

    $this->withHeaders(['X-Device-Id' => 'pad-1'])->postJson('/api/v1/short-code/clear-lock', ['user_id' => $this->almaz->id, 'pin' => '5566'])
        ->assertStatus(400)
        ->assertJsonPath('message_key', 'idempotency.key_required');
    ($this->clear)(['user_id' => $this->almaz->id])
        ->assertStatus(422)
        ->assertJsonPath('message_key', 'validation.failed');
    $stranger = makeUser(Branch::factory()->create(), 'waiter');
    ($this->clear)(['user_id' => $stranger->id, 'pin' => '5566'])->assertStatus(404);

    expect($this->almaz->fresh()?->isPinLocked())->toBeTrue();
})->group('module:identity', 'feature');

it('gives pad.clear_lock to the admin and the manager through its grant-only migration', function () {
    Permission::query()->where('name', 'pad.clear_lock')->delete();
    app(PermissionRegistrar::class)->forgetCachedPermissions();

    /** @var Migration $migration */
    $migration = require database_path('migrations/2026_12_10_100000_grant_pad_clear_lock_permission.php');
    $migration->up();
    $migration->up();

    expect(PermissionRegistry::rolesFor('pad.clear_lock'))->toBe(['admin', 'manager'])
        ->and(Role::findByName('admin', 'web')->hasPermissionTo('pad.clear_lock'))->toBeTrue()
        ->and(Role::findByName('manager', 'web')->hasPermissionTo('pad.clear_lock'))->toBeTrue()
        ->and(Role::findByName('waiter', 'web')->hasPermissionTo('pad.clear_lock'))->toBeFalse()
        ->and(Permission::query()->where('name', 'pad.clear_lock')->count())->toBe(1);
})->group('module:identity', 'feature');
