<?php

declare(strict_types=1);

use App\Modules\Identity\Support\GrantRegistryPermissions;
use Illuminate\Database\Migrations\Migration;

/**
 * Phase 6 follow-up (per-waiter pad locks, Ramin 2026-12-10, ADR 0035): pad.clear_lock (the PIN POST /short-code/clear-lock asks for,
 * lifting a waiter's short-code lock before its 15 minutes run out) joins Identity's PermissionRegistry for the admin and the manager. A
 * deploy never runs seeders, so this grant-only migration puts it and its default grants in the live database before the route uses it.
 * All the work, and the guarantees (never revokes, creates no role, idempotent, clears spatie's cache), are in GrantRegistryPermissions,
 * which reads the registry.
 */
return new class extends Migration
{
    public function up(): void
    {
        GrantRegistryPermissions::run();
    }

    /**
     * Does nothing, on purpose: rolling back must never take access away or delete a permission that rows elsewhere point at.
     */
    public function down(): void {}
};
