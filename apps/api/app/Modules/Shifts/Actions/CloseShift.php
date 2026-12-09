<?php

declare(strict_types=1);

namespace App\Modules\Shifts\Actions;

use App\Modules\Audit\Contracts\AuditedAction;
use App\Modules\Shifts\Counts\DraftBuilder;
use App\Modules\Shifts\Enums\CountType;
use App\Modules\Shifts\Enums\ShiftStatus;
use App\Modules\Shifts\Exceptions\ShiftError;
use App\Modules\Shifts\Models\ShiftInstance;
use App\Modules\Shifts\Support\ShiftAccess;
use App\Shared\Models\Station;
use App\Shared\StateMachine\Verdict;
use Carbon\CarbonImmutable;

/**
 * POST /shifts/{shift}/close (phase-3 plan section 4): `open -> counting`. The person who counts at the shift's station presses Close;
 * the admin and the manager close any station's shift (they count everywhere through stations.all; shifts.manage is the admin's).
 * The shift row is locked FOR UPDATE, which is what makes the freeze real (the Ledger's enforcement check takes the same row in share
 * mode: a movement that began first finishes first and is inside the counted figure, one that starts after finds the shift no longer
 * `open` and is refused 409 inventory.shift.required, section 10.1). One draft closing
 * count is made per stock place of the station, with its expected figure shown live from the ledger (DraftBuilder). A station with no
 * place to count and no cash drawer has nothing to count: the shift goes straight on to `locked`. Any other status than `open` is 409
 * shifts.shift.not_open naming it (a shift still `opening` is cancelled or opened, not closed). A repeat on a `counting` shift
 * answers it and writes nothing, not even an audit row. One AuditedAction (shift.close).
 */
final class CloseShift
{
    public function __construct(
        private readonly AuditedAction $audit,
        private readonly ShiftAccess $access,
        private readonly DraftBuilder $drafts,
    ) {}

    /**
     * @throws ShiftError auth.forbidden, shifts.station.forbidden (403); shifts.shift.not_open (409)
     */
    public function handle(ShiftInstance $shift): ShiftInstance
    {
        $person = $this->access->person('shifts.count');
        if (! $this->access->mayManage($person)) {
            $this->access->assertAt($person, 'shifts.count', Station::query()->withTrashed()->findOrFail($shift->station_id));
        }
        if (self::verdict($shift)->settled()) {
            return $shift;
        }

        try {
            return $this->audit->run(function (ShiftInstance $s) use ($person): ShiftInstance {
                ShiftLock::refresh($s);
                if ($s->status === ShiftStatus::Counting) {
                    throw AlreadyReached::here();
                }
                if ($s->status !== ShiftStatus::Open) {
                    throw ShiftError::notOpen($s->status->value);
                }
                $now = CarbonImmutable::now()->startOfSecond();
                $to = $s->status->transitionTo(ShiftStatus::Counting);
                $s->forceFill([
                    'status' => $to,
                    'open_key' => $to->openKey(),
                    'closed_by_user_id' => $person,
                    'closing_started_at' => $now,
                    'version' => $s->version + 1,
                ])->save();

                [$counts] = $this->drafts->build($s, CountType::Closing);
                $drawer = $this->drafts->buildCash($s, CountType::Closing);
                if ($counts === [] && $drawer === null) {
                    $locked = $s->status->transitionTo(ShiftStatus::Locked);
                    $s->forceFill([
                        'status' => $locked,
                        'open_key' => $locked->openKey(),
                        'submitted_at' => $now,
                        'locked_at' => $now,
                        'version' => $s->version + 1,
                    ])->save();
                }

                return $s;
            }, $shift, 'shift.close');
        } catch (AlreadyReached) {
            return ShiftInstance::query()->findOrFail($shift->id);
        }
    }

    /**
     * The shift's own rule, read by the action and by the shift's `actions` list (ADR 0032): an open shift is closed (its closing count
     * starts); one already counting is a repeat; any other status is no close.
     */
    public static function verdict(ShiftInstance $shift): Verdict
    {
        if ($shift->status === ShiftStatus::Counting) {
            return Verdict::repeat();
        }

        return Verdict::unless($shift->status !== ShiftStatus::Open, ShiftError::notOpen($shift->status->value));
    }
}
