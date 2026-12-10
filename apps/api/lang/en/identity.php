<?php

declare(strict_types=1);

/*
 * English messages for errors raised by App\Modules\Identity (message_key = identity.<group>.<name>). Every key has an
 * Amharic twin in lang/am/identity.php (rule 9); tests/Modules/Identity/IdentitySchemaTest.php keeps the two in step.
 */
return [
    'login' => [
        'invalid' => 'The phone number or password is not right.',
    ],
    'demo_login' => [
        'unavailable' => 'There is no demo account for that role.',
        'not_demo_branch' => 'Only the demo bakery\'s admin can switch the demo sign-in buttons.',
    ],
    'branch' => [
        'required' => 'Say which branch you mean (branch_id).',
    ],
    'user' => [
        'inactive' => 'This account is switched off; ask the admin.',
        'self_lockout' => 'You cannot take away your own admin role or switch off your own account. Another admin can.',
        'last_admin' => 'This is the branch\'s last active admin. Add or switch on another admin first.',
    ],
    'device' => [
        'required' => 'This device must send its X-Device-Id header.',
        'revoked' => 'This device was revoked; ask the admin to enrol this tablet as a new device.',
        'unknown' => 'This tablet is not enrolled; ask the admin to enrol it on this screen.',
        'other_branch' => 'This tablet is enrolled in another branch; ask the admin.',
        'fingerprint_taken' => 'This device is already enrolled.',
        'kind_invalid' => 'A device is a tablet, a till, a kitchen screen or a print bridge.',
    ],
    // step 5.3a: the print bridge signs in with its own token (Authorization: Bridge <token>)
    'bridge' => [
        'unknown' => 'This print bridge is not enrolled, or its token is wrong. Enrol it as a device of kind bridge and paste the token it was given.',
        'revoked' => 'This print bridge was revoked. Ask the admin to enrol it again as a new device and paste the new token.',
    ],
    'acting_session' => [
        'expired' => 'Your short-code session has ended; enter your code again.',
    ],
    'channel' => [
        'forbidden' => 'You may not follow this live channel.',
    ],
    'short_code' => [
        'format' => 'A short code is 4 to 6 digits.',
        'taken' => 'Another person in this branch already uses that short code.',
        'invalid' => 'That short code is not right.',
        'locked' => 'Too many wrong codes; try again in a few minutes.',
    ],
    'pin' => [
        'rejected' => 'That PIN does not belong to someone allowed to approve this.',
    ],
    // the pad's lock screen (ADR 0035): a manager's or the admin's PIN lifts a waiter's lock
    'clear_lock' => [
        'pin_required' => 'A manager or the admin must type their PIN (4 to 6 digits) to clear the lock.',
    ],
];
