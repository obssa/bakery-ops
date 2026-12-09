<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * POST /short-code/clear-lock: whose lock (user_id, optional: without it only this device's lock is lifted) and the PIN of the
 * manager or admin who allows it (their short code: 4 to 6 digits, typed on the pad).
 */
final class ClearShortCodeLockRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'user_id' => ['sometimes', 'nullable', 'integer'],
            'pin' => ['required', 'string', 'regex:/^[0-9]{4,6}$/'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'pin.required' => __('identity.clear_lock.pin_required'),
        ];
    }

    public function userId(): ?int
    {
        $id = $this->validated('user_id');

        return is_numeric($id) ? (int) $id : null;
    }

    public function pin(): string
    {
        $pin = $this->validated('pin');

        return is_string($pin) ? $pin : '';
    }
}
